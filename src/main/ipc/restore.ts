import { randomUUID } from 'node:crypto'
import {
  restorePreviewContract,
  restoreApplySingleFileContract,
  restoreListIncompleteContract,
  restoreRollbackIncompleteContract,
  restoreRetryIncompleteContract
} from '../../shared/ipc-contract/channels/restore'
import { openHistoryDb } from '../db/history-db'
import { readFileContent } from '../fs/file-content'
import { readFileAtCheckpoint } from '../history/query'
import { computeDiff } from '../history/diff-engine'
import { createCheckpoint } from '../history/create-checkpoint'
import { getManifestFilePath, readManifest } from '../history/manifest'
import {
  createRestoreJournal,
  transitionRestoreJournal,
  writeRestoreJournal
} from '../history/restore-journal'
import { applyRestoreWhileLocked } from '../history/restore-apply'
import { acquireRestoreLock, releaseRestoreLock } from '../history/restore-lock'
import {
  findIncompleteRestoreOperations,
  rollbackIncompleteRestoreOperation,
  retryIncompleteRestoreOperation
} from '../history/restore-recovery'
import { createConfigStore } from '../project/config-store'
import { createProtectedPathRules } from '../security/path-rules'
import { registerIpcHandler } from './registry'
import { IpcHandlerError } from './errors'

/** requirements.md 15.6節・AC-009の単一ファイル復元IPC（TASK-062）。 */
export function registerRestoreIpcHandlers(): void {
  registerIpcHandler(restorePreviewContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const checkpointResult = await readFileAtCheckpoint(
        input.rootPath,
        db,
        input.checkpointId,
        input.filePath
      )
      if (!checkpointResult.ok) {
        throw new IpcHandlerError(
          'INVALID_PAYLOAD',
          `restore:preview failed: ${checkpointResult.reason}`
        )
      }

      const currentResult = await readFileContent(input.rootPath, input.filePath)
      const currentContent = currentResult.ok ? currentResult.content : ''
      const diff = await computeDiff(
        { content: currentContent },
        { content: checkpointResult.content }
      )
      return { diff }
    } finally {
      db.close()
    }
  })

  registerIpcHandler(restoreApplySingleFileContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const manifestFilePath = getManifestFilePath(input.rootPath, input.checkpointId)
      const manifest = await readManifest(manifestFilePath).catch(() => null)
      if (!manifest) {
        throw new IpcHandlerError(
          'INVALID_PAYLOAD',
          'restore:apply-single-file failed: CHECKPOINT_NOT_FOUND'
        )
      }
      if (!manifest.files.some((file) => file.relativePath === input.filePath)) {
        throw new IpcHandlerError(
          'INVALID_PAYLOAD',
          'restore:apply-single-file failed: FILE_NOT_IN_MANIFEST'
        )
      }

      // 2026-07-28コードレビューFIX-007対応: 保護パスへの復元は、明示的な
      // confirmProtectedPathなしでは拒否する。
      const config = await createConfigStore(input.rootPath).readConfig()
      const protectedPathRules = createProtectedPathRules(config.protectedPaths)
      if (
        protectedPathRules.requiresDeleteConfirmation(input.filePath) &&
        !input.confirmProtectedPath
      ) {
        throw new IpcHandlerError(
          'PROTECTED_PATH',
          'restore:apply-single-file failed: PROTECTED_PATH_CONFIRMATION_REQUIRED'
        )
      }

      // 2026-07-28コードレビューFIX-006対応: 現在のファイルが削除済みの場合、
      // 退避チェックポイント作成が未捕捉の例外になる問題を避けるため、事前に専用エラーで拒否する。
      const currentFileResult = await readFileContent(input.rootPath, input.filePath)
      if (!currentFileResult.ok) {
        throw new IpcHandlerError(
          'FILE_CONFLICT',
          `restore:apply-single-file failed: CURRENT_FILE_NOT_FOUND (${currentFileResult.reason})`
        )
      }

      // 2026-07-28コードレビューFIX-004対応: 退避チェックポイント作成の前にロックを取得し、
      // 退避作成から最終journal保存までを1つのロックで一貫して保護する。
      const lockResult = await acquireRestoreLock(input.rootPath)
      if (!lockResult.ok) {
        throw new IpcHandlerError(
          'INVALID_PAYLOAD',
          'restore:apply-single-file failed: RESTORE_LOCKED'
        )
      }

      try {
        const beforeRestoreResult = await createCheckpoint(
          input.rootPath,
          db,
          {
            projectId: input.projectId,
            title: `復元前の退避: ${input.filePath}`,
            description: `チェックポイント${input.checkpointId}への復元前の自動退避`,
            type: 'before_restore',
            taskId: null,
            researchSessionId: null,
            createdBy: 'system',
            changedRelativePaths: [input.filePath]
          },
          { skipRestoreLockCheck: true }
        )
        if (!beforeRestoreResult.ok) {
          throw new IpcHandlerError(
            'INVALID_PAYLOAD',
            `restore:apply-single-file failed: ${beforeRestoreResult.reason}`
          )
        }

        const preparingJournal = createRestoreJournal({
          operationId: randomUUID(),
          targetRelativePaths: [input.filePath],
          beforeRestoreCheckpointId: beforeRestoreResult.checkpointId,
          sourceCheckpointId: input.checkpointId
        })
        const readyTransition = transitionRestoreJournal(preparingJournal, 'ready')
        if (!readyTransition.ok) {
          throw new IpcHandlerError(
            'INTERNAL_ERROR',
            'restore:apply-single-file failed: INVALID_TRANSITION'
          )
        }
        await writeRestoreJournal(input.rootPath, readyTransition.journal)

        const applyResult = await applyRestoreWhileLocked(
          input.rootPath,
          readyTransition.journal,
          manifest
        )

        const fileOutcome = applyResult.files.find((file) => file.relativePath === input.filePath)

        return {
          beforeRestoreCheckpointId: beforeRestoreResult.checkpointId,
          journalStatus: applyResult.journal.status === 'completed' ? 'completed' : 'failed',
          applied: fileOutcome?.applied ?? false
        }
      } finally {
        await releaseRestoreLock(input.rootPath)
      }
    } finally {
      db.close()
    }
  })

  registerIpcHandler(restoreListIncompleteContract, async (input) => {
    const operations = await findIncompleteRestoreOperations(input.rootPath)
    return { operations }
  })

  registerIpcHandler(restoreRollbackIncompleteContract, async (input) => {
    return rollbackIncompleteRestoreOperation(input.rootPath, input.operationId)
  })

  registerIpcHandler(restoreRetryIncompleteContract, async (input) => {
    try {
      return await retryIncompleteRestoreOperation(input.rootPath, input.operationId)
    } catch (error) {
      throw new IpcHandlerError(
        'INVALID_PAYLOAD',
        `restore:retry-incomplete failed: ${error instanceof Error ? error.message : 'unknown error'}`
      )
    }
  })
}
