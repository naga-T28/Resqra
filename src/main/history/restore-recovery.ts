import { randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { getManifestFilePath, readManifest } from './manifest'
import { verifyManifestIntegrity, type ManifestIntegrityStatus } from './integrity-check'
import { applyRestore } from './restore-apply'
import { releaseRestoreLock } from './restore-lock'
import {
  createRestoreJournal,
  transitionRestoreJournal,
  writeRestoreJournal,
  readRestoreJournal,
  type RestoreJournal,
  type RestoreJournalStatus
} from './restore-journal'

const INCOMPLETE_STATUSES: readonly RestoreJournalStatus[] = [
  'preparing',
  'ready',
  'applying',
  'rolling_back'
]

export type IncompleteRestoreIntegrityStatus = ManifestIntegrityStatus | 'unknown'

export interface IncompleteRestoreOperation {
  readonly operationId: string
  readonly status: RestoreJournalStatus
  readonly targetRelativePaths: readonly string[]
  /**
   * `sourceCheckpointId`が記録されている場合の、復元元チェックポイントmanifestの
   * 整合性検証結果。「再試行」を許可してよいかの判定に使う（受け入れ基準3）。
   * `sourceCheckpointId`が記録されていない場合は`unknown`とし、再試行は許可しない。
   */
  readonly integrityStatus: IncompleteRestoreIntegrityStatus
}

async function listOperationIds(rootPath: string): Promise<readonly string[]> {
  const operationsDirPath = path.join(rootPath, '.researchflow', 'history', 'operations')
  try {
    return await readdir(operationsDirPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }
    throw error
  }
}

/**
 * requirements.md 15.6節・design.md 7.7節の起動時未完了ジャーナル検出（TASK-063、
 * docs/tasks.md T-REST-030）。指定プロジェクトの`.researchflow/history/operations/`配下を
 * 走査し、`completed`/`failed`/`rolled_back`以外の状態にあるjournalを未完了操作として返す。
 * この関数はアプリ起動後・対象プロジェクトを開く前に呼び出される前提のため、呼び出しの
 * 副作用として、クラッシュにより残留した可能性のある復元排他ロック（TASK-061）を解放する
 * （新規に開始されるプロセスが唯一の実行主体であるため、残留ロックは安全に破棄してよい）。
 */
export async function findIncompleteRestoreOperations(
  rootPath: string
): Promise<readonly IncompleteRestoreOperation[]> {
  await releaseRestoreLock(rootPath)

  const operationIds = await listOperationIds(rootPath)
  const results: IncompleteRestoreOperation[] = []

  for (const operationId of operationIds) {
    let journal: RestoreJournal
    try {
      journal = await readRestoreJournal(rootPath, operationId)
    } catch {
      continue
    }
    if (!INCOMPLETE_STATUSES.includes(journal.status)) {
      continue
    }

    let integrityStatus: IncompleteRestoreIntegrityStatus = 'unknown'
    if (journal.sourceCheckpointId) {
      const manifestFilePath = getManifestFilePath(rootPath, journal.sourceCheckpointId)
      const integrity = await verifyManifestIntegrity(rootPath, manifestFilePath)
      integrityStatus = integrity.status
    }

    results.push({
      operationId: journal.operationId,
      status: journal.status,
      targetRelativePaths: journal.files.map((file) => file.relativePath),
      integrityStatus
    })
  }

  return results
}

export interface RestoreRecoveryActionResult {
  readonly operationId: string
  readonly status: RestoreJournalStatus
}

/**
 * 未完了の復元操作を「操作前状態へロールバック」する（design.md 7.7節の既定選択肢、
 * 受け入れ基準2）。`applying`状態の場合は`rolling_back`へ遷移させたうえで、
 * `beforeRestoreCheckpointId`が指す退避チェックポイントの内容を対象ファイルへ
 * 再適用（`applyRestore`を新規操作として呼び出す）し、完了後`rolled_back`へ遷移する。
 * `preparing`/`ready`状態（ファイルの適用が一度も行われていない）の場合は、本番ファイルへの
 * 書込みが発生していないためロールバックする内容がなく、journalはそのまま返す。
 */
export async function rollbackIncompleteRestoreOperation(
  rootPath: string,
  operationId: string
): Promise<RestoreRecoveryActionResult> {
  const journal = await readRestoreJournal(rootPath, operationId)

  if (journal.status !== 'applying' && journal.status !== 'rolling_back') {
    return { operationId: journal.operationId, status: journal.status }
  }

  let rollingBackJournal = journal
  if (journal.status === 'applying') {
    const transition = transitionRestoreJournal(journal, 'rolling_back')
    if (!transition.ok) {
      throw new Error(`invalid journal transition to 'rolling_back' from '${journal.status}'`)
    }
    rollingBackJournal = transition.journal
    await writeRestoreJournal(rootPath, rollingBackJournal)
  }

  if (!rollingBackJournal.beforeRestoreCheckpointId) {
    throw new Error(
      `cannot roll back operation ${operationId}: no beforeRestoreCheckpointId recorded`
    )
  }

  const manifestFilePath = getManifestFilePath(
    rootPath,
    rollingBackJournal.beforeRestoreCheckpointId
  )
  const manifest = await readManifest(manifestFilePath)

  const targetRelativePaths = rollingBackJournal.files.map((file) => file.relativePath)
  const preparingRollbackJournal = createRestoreJournal({
    operationId: randomUUID(),
    targetRelativePaths
  })
  const readyRollbackTransition = transitionRestoreJournal(preparingRollbackJournal, 'ready')
  if (!readyRollbackTransition.ok) {
    throw new Error('unexpected: preparing -> ready transition should always be allowed')
  }

  await applyRestore(rootPath, readyRollbackTransition.journal, manifest)

  const rolledBackTransition = transitionRestoreJournal(rollingBackJournal, 'rolled_back')
  if (!rolledBackTransition.ok) {
    throw new Error(
      `invalid journal transition to 'rolled_back' from '${rollingBackJournal.status}'`
    )
  }
  await writeRestoreJournal(rootPath, rolledBackTransition.journal)

  return { operationId: rolledBackTransition.journal.operationId, status: 'rolled_back' }
}

/**
 * 未完了の復元操作を「再試行」する（design.md 7.7節、受け入れ基準3）。
 * `sourceCheckpointId`が指す復元元チェックポイントのmanifest整合性が`valid`の場合のみ
 * 許可し、それ以外（`missing_objects`/`hash_mismatch`/`sourceCheckpointId`未記録）では
 * 例外を投げて拒否する。許可された場合、同じ対象ファイルへ`applyRestore`を新規操作として
 * 再実行する。元のjournalが`applying`のままの場合は、新しい試行に置き換わったことを示すため
 * `failed`へ遷移させる。
 */
export async function retryIncompleteRestoreOperation(
  rootPath: string,
  operationId: string
): Promise<RestoreRecoveryActionResult> {
  const journal = await readRestoreJournal(rootPath, operationId)

  if (!journal.sourceCheckpointId) {
    throw new Error(`cannot retry operation ${operationId}: no sourceCheckpointId recorded`)
  }

  const manifestFilePath = getManifestFilePath(rootPath, journal.sourceCheckpointId)
  const integrity = await verifyManifestIntegrity(rootPath, manifestFilePath)
  if (integrity.status !== 'valid' || !integrity.manifest) {
    throw new Error(
      `cannot retry operation ${operationId}: source manifest integrity is ${integrity.status}`
    )
  }

  const targetRelativePaths = journal.files.map((file) => file.relativePath)
  const preparingRetryJournal = createRestoreJournal({
    operationId: randomUUID(),
    targetRelativePaths,
    beforeRestoreCheckpointId: journal.beforeRestoreCheckpointId,
    sourceCheckpointId: journal.sourceCheckpointId
  })
  const readyRetryTransition = transitionRestoreJournal(preparingRetryJournal, 'ready')
  if (!readyRetryTransition.ok) {
    throw new Error('unexpected: preparing -> ready transition should always be allowed')
  }

  const applyResult = await applyRestore(rootPath, readyRetryTransition.journal, integrity.manifest)

  if (journal.status === 'applying') {
    const failedTransition = transitionRestoreJournal(journal, 'failed')
    if (failedTransition.ok) {
      await writeRestoreJournal(rootPath, failedTransition.journal)
    }
  }

  return { operationId: applyResult.journal.operationId, status: applyResult.journal.status }
}
