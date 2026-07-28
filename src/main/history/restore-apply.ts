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
  getRestoreOperationDirPath
} from './restore-journal'
import { acquireRestoreLock, releaseRestoreLock } from './restore-lock'

export interface RestoreApplyFileOutcome {
  readonly relativePath: string
  readonly applied: boolean
  readonly reason?: 'HASH_MISMATCH' | 'OUTSIDE_ROOT' | 'NOT_IN_MANIFEST'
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

/**
 * requirements.md 15.6節・design.md 7.7節の復元適用（TASK-060）。渡される`journal`は
 * `ready`状態であることを前提とし（design.md 7.7節手順6でユーザー承認済み）、まず
 * `applying`へ遷移させたうえで、journalが列挙する各ファイルをステージング展開→
 * ハッシュ検証→原子的rename置換の順に処理する。ハッシュ検証に失敗したファイルは
 * 本番パスへ反映せず、`applied: false`のままjournalに記録する。全ファイルの適用に
 * 成功した場合のみjournalを`completed`へ、1件でも失敗した場合は`failed`へ遷移させる。
 * 失敗時のロールバック実行・保護パスへの追加確認UIはいずれも対象外
 * （今回行わないこと節、未解決事項参照）。呼び出し元が退避チェックポイント
 * （`before_restore`）を事前に作成済みであることを前提とする。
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

async function applyRestoreWhileLocked(
  rootPath: string,
  readyJournal: RestoreJournal,
  manifest: CheckpointManifest
): Promise<RestoreApplyResult> {
  const applyingTransition = transitionRestoreJournal(readyJournal, 'applying')
  if (!applyingTransition.ok) {
    throw new Error(`invalid journal transition to 'applying' from '${readyJournal.status}'`)
  }

  let journal = applyingTransition.journal
  const outcomes: RestoreApplyFileOutcome[] = []
  let hasFailure = false

  for (const fileState of journal.files) {
    const manifestEntry = manifest.files.find(
      (file) => file.relativePath === fileState.relativePath
    )
    if (!manifestEntry) {
      hasFailure = true
      outcomes.push({
        relativePath: fileState.relativePath,
        applied: false,
        reason: 'NOT_IN_MANIFEST'
      })
      continue
    }

    const resolved = await resolveRealPathWithinRoot(rootPath, fileState.relativePath)
    if (!resolved.ok) {
      hasFailure = true
      outcomes.push({
        relativePath: fileState.relativePath,
        applied: false,
        reason: 'OUTSIDE_ROOT'
      })
      continue
    }

    const staged = await stageAndVerifyFile(rootPath, journal.operationId, manifestEntry)
    if (!staged.ok) {
      hasFailure = true
      outcomes.push({
        relativePath: fileState.relativePath,
        applied: false,
        reason: 'HASH_MISMATCH'
      })
      continue
    }

    await mkdir(path.dirname(resolved.absolutePath), { recursive: true })
    await rename(staged.stagingPath, resolved.absolutePath)

    journal = updateRestoreJournalFileState(journal, fileState.relativePath, {
      applied: true,
      stagingPath: staged.stagingPath
    })
    outcomes.push({ relativePath: fileState.relativePath, applied: true })
  }

  const finalTransition = transitionRestoreJournal(journal, hasFailure ? 'failed' : 'completed')
  if (!finalTransition.ok) {
    throw new Error(`unexpected invalid journal transition from '${journal.status}'`)
  }

  return { journal: finalTransition.journal, files: outcomes }
}
