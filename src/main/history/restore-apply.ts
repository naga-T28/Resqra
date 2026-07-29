import { createHash } from 'node:crypto'
import { mkdir, readFile, rename } from 'node:fs/promises'
import path from 'node:path'
import { resolveRealPathWithinRoot } from '../security/path-guard'
import { atomicWriteFile } from '../fs/atomic-write'
import { loadObject } from './object-store'
import type { CheckpointManifest, ManifestFileEntry } from './manifest'
import {
  type RestoreJournal,
  transitionRestoreJournal,
  updateRestoreJournalFileState,
  writeRestoreJournal,
  getRestoreOperationDirPath
} from './restore-journal'
import { acquireRestoreLock, releaseRestoreLock } from './restore-lock'

export interface RestoreApplyFileOutcome {
  readonly relativePath: string
  readonly applied: boolean
  readonly reason?:
    'HASH_MISMATCH' | 'OUTSIDE_ROOT' | 'NOT_IN_MANIFEST' | 'STAGING_FAILED' | 'RENAME_FAILED'
}

export interface RestoreApplyResult {
  readonly journal: RestoreJournal
  readonly files: readonly RestoreApplyFileOutcome[]
}

function computeContentHash(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

function getStagingDirPath(rootPath: string, operationId: string): string {
  return path.join(getRestoreOperationDirPath(rootPath, operationId), 'staging')
}

type StageAndVerifyResult =
  | { readonly ok: true; readonly stagingPath: string }
  | { readonly ok: false; readonly reason: 'HASH_MISMATCH' }

/**
 * オブジェクトストア（TASK-032）から内容を取得してステージング領域へ展開し、
 * 展開後のファイルを読み直して実際の内容ハッシュがmanifest記録値と一致するかを検証する
 * （requirements.md 15.6節）。書込み後に読み直すのは、書込み過程での破損も検知するため。
 */
async function stageAndVerifyFile(
  rootPath: string,
  operationId: string,
  fileEntry: ManifestFileEntry
): Promise<StageAndVerifyResult> {
  const content = await loadObject(rootPath, fileEntry.contentHash)
  const stagingAbsolutePath = path.join(
    getStagingDirPath(rootPath, operationId),
    fileEntry.relativePath
  )
  await mkdir(path.dirname(stagingAbsolutePath), { recursive: true })
  await atomicWriteFile(stagingAbsolutePath, content)

  const stagedContent = await readFile(stagingAbsolutePath)
  if (computeContentHash(stagedContent) !== fileEntry.contentHash) {
    return { ok: false, reason: 'HASH_MISMATCH' }
  }
  return { ok: true, stagingPath: stagingAbsolutePath }
}

interface VerifiedFileEntry {
  readonly relativePath: string
  readonly absolutePath: string
  readonly stagingPath: string
}

/**
 * requirements.md 15.6節・design.md 7.7節の復元適用（TASK-060）。渡される`journal`は
 * `ready`状態であることを前提とし（design.md 7.7節手順6でユーザー承認済み）、`applying`へ
 * 遷移させたうえで排他ロックを取得・解放する。実処理は`applyRestoreWhileLocked`に委譲する。
 * requirements.md 15.6節・TASK-061: 処理の開始から終了までの間、復元排他ロックを
 * 保持する。既に他の復元処理がロックを保持している場合は例外を投げて拒否する。
 */
export async function applyRestore(
  rootPath: string,
  readyJournal: RestoreJournal,
  manifest: CheckpointManifest
): Promise<RestoreApplyResult> {
  const lockResult = await acquireRestoreLock(rootPath)
  if (!lockResult.ok) {
    throw new Error(`restore is locked: cannot start another restore operation for ${rootPath}`)
  }

  try {
    return await applyRestoreWhileLocked(rootPath, readyJournal, manifest)
  } finally {
    await releaseRestoreLock(rootPath)
  }
}

/**
 * `applyRestore`から排他ロックの取得・解放を除いた本体。呼び出し元が既に
 * `acquireRestoreLock`でロックを保持している場合（TASK-062の単一ファイル復元IPCが、
 * 退避チェックポイント作成から適用完了までを1つのロックで一貫して保護するために使う）は、
 * `applyRestore`を経由せずこちらを直接呼び出すことで二重ロック取得を避ける
 * （2026-07-28コードレビューFIX-004対応）。
 *
 * design.md 7.7節が求める「全対象をステージング展開・検証してから適用する」という
 * 二段階処理として実装する（2026-07-28コードレビューFIX-003対応。以前の実装はファイル
 * ごとに検証直後へ適用しており、後続ファイルの検証失敗を先行ファイル適用後に検出する
 * 問題があった）。第1段階で全ファイルをステージング展開・ハッシュ検証し、1件でも
 * 失敗すればどのファイルも本番パスへ反映せず`failed`へ遷移する。第2段階は全ファイルの
 * 検証に成功した場合のみ実行し、ファイルを1件適用するたびに`writeRestoreJournal`で
 * journalを原子的に永続化する。`applying`への遷移自体も処理開始時に直ちに永続化し、
 * 想定外の例外発生時も`failed`として永続化してから再送出する。ロールバック実行自体・
 * 保護パスへの追加確認UIはいずれも対象外（今回行わないこと節、未解決事項参照）。
 * 呼び出し元が退避チェックポイント（`before_restore`）を事前に作成済みであることを
 * 前提とする。
 */
export async function applyRestoreWhileLocked(
  rootPath: string,
  readyJournal: RestoreJournal,
  manifest: CheckpointManifest
): Promise<RestoreApplyResult> {
  const applyingTransition = transitionRestoreJournal(readyJournal, 'applying')
  if (!applyingTransition.ok) {
    throw new Error(`invalid journal transition to 'applying' from '${readyJournal.status}'`)
  }
  let journal = applyingTransition.journal
  await writeRestoreJournal(rootPath, journal)

  try {
    // 元のjournal.files順で結果を返すため、確定順に追記するoutcomesとは別に
    // relativePathをキーとするMapで一旦保持し、最後にjournal.files順へ整列する。
    const outcomeByPath = new Map<string, RestoreApplyFileOutcome>()
    const verifiedEntries: VerifiedFileEntry[] = []
    let hasVerificationFailure = false

    for (const fileState of journal.files) {
      const manifestEntry = manifest.files.find(
        (file) => file.relativePath === fileState.relativePath
      )
      if (!manifestEntry) {
        hasVerificationFailure = true
        outcomeByPath.set(fileState.relativePath, {
          relativePath: fileState.relativePath,
          applied: false,
          reason: 'NOT_IN_MANIFEST'
        })
        continue
      }

      const resolved = await resolveRealPathWithinRoot(rootPath, fileState.relativePath)
      if (!resolved.ok) {
        hasVerificationFailure = true
        outcomeByPath.set(fileState.relativePath, {
          relativePath: fileState.relativePath,
          applied: false,
          reason: 'OUTSIDE_ROOT'
        })
        continue
      }

      let staged: StageAndVerifyResult
      try {
        staged = await stageAndVerifyFile(rootPath, journal.operationId, manifestEntry)
      } catch {
        hasVerificationFailure = true
        outcomeByPath.set(fileState.relativePath, {
          relativePath: fileState.relativePath,
          applied: false,
          reason: 'STAGING_FAILED'
        })
        continue
      }
      if (!staged.ok) {
        hasVerificationFailure = true
        outcomeByPath.set(fileState.relativePath, {
          relativePath: fileState.relativePath,
          applied: false,
          reason: 'HASH_MISMATCH'
        })
        continue
      }

      verifiedEntries.push({
        relativePath: fileState.relativePath,
        absolutePath: resolved.absolutePath,
        stagingPath: staged.stagingPath
      })
    }

    if (hasVerificationFailure) {
      for (const entry of verifiedEntries) {
        outcomeByPath.set(entry.relativePath, { relativePath: entry.relativePath, applied: false })
      }
      const failedTransition = transitionRestoreJournal(journal, 'failed')
      if (!failedTransition.ok) {
        throw new Error(`unexpected invalid journal transition from '${journal.status}'`)
      }
      journal = failedTransition.journal
      await writeRestoreJournal(rootPath, journal)
      const outcomes = journal.files.map((fileState) => {
        const outcome = outcomeByPath.get(fileState.relativePath)
        if (!outcome) {
          throw new Error(`missing outcome for ${fileState.relativePath}`)
        }
        return outcome
      })
      return { journal, files: outcomes }
    }

    // ここに到達する時点では全ファイルの検証に成功しており（hasVerificationFailureがfalse）、
    // verifiedEntriesはjournal.filesと同じ順序で構築されているため、そのまま追記してよい。
    const outcomes: RestoreApplyFileOutcome[] = []
    let hasApplyFailure = false
    for (const entry of verifiedEntries) {
      try {
        await mkdir(path.dirname(entry.absolutePath), { recursive: true })
        await rename(entry.stagingPath, entry.absolutePath)
      } catch {
        hasApplyFailure = true
        outcomes.push({
          relativePath: entry.relativePath,
          applied: false,
          reason: 'RENAME_FAILED'
        })
        journal = updateRestoreJournalFileState(journal, entry.relativePath, {
          applied: false,
          stagingPath: null
        })
        await writeRestoreJournal(rootPath, journal)
        continue
      }
      // 適用済みファイルはrename済みでステージングパス自体が既に存在しないため、
      // stagingPathはnullへ戻す（2026-07-28コードレビューFIX-003 Medium対応）。
      journal = updateRestoreJournalFileState(journal, entry.relativePath, {
        applied: true,
        stagingPath: null
      })
      await writeRestoreJournal(rootPath, journal)
      outcomes.push({ relativePath: entry.relativePath, applied: true })
    }

    const finalTransition = transitionRestoreJournal(
      journal,
      hasApplyFailure ? 'failed' : 'completed'
    )
    if (!finalTransition.ok) {
      throw new Error(`unexpected invalid journal transition from '${journal.status}'`)
    }
    journal = finalTransition.journal
    await writeRestoreJournal(rootPath, journal)

    return { journal, files: outcomes }
  } catch (error) {
    const failedTransition = transitionRestoreJournal(journal, 'failed')
    if (failedTransition.ok) {
      journal = failedTransition.journal
      await writeRestoreJournal(rootPath, journal)
    }
    throw error
  }
}
