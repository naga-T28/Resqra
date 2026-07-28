import { randomUUID } from 'node:crypto'
import {
  restorePreviewContract,
  restoreApplySingleFileContract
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
import { applyRestore } from '../history/restore-apply'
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

      const beforeRestoreResult = await createCheckpoint(input.rootPath, db, {
        projectId: input.projectId,
        title: `復元前の退避: ${input.filePath}`,
        description: `チェックポイント${input.checkpointId}への復元前の自動退避`,
        type: 'before_restore',
        taskId: null,
        researchSessionId: null,
        createdBy: 'system',
        changedRelativePaths: [input.filePath]
      })
      if (!beforeRestoreResult.ok) {
        throw new IpcHandlerError(
          'INVALID_PAYLOAD',
          `restore:apply-single-file failed: ${beforeRestoreResult.reason}`
        )
      }

      const preparingJournal = createRestoreJournal({
        operationId: randomUUID(),
        targetRelativePaths: [input.filePath]
      })
      const readyTransition = transitionRestoreJournal(preparingJournal, 'ready')
      if (!readyTransition.ok) {
        throw new IpcHandlerError(
          'INTERNAL_ERROR',
          'restore:apply-single-file failed: INVALID_TRANSITION'
        )
      }
      await writeRestoreJournal(input.rootPath, readyTransition.journal)

      let applyResult
      try {
        applyResult = await applyRestore(input.rootPath, readyTransition.journal, manifest)
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('restore is locked')) {
          throw new IpcHandlerError(
            'INVALID_PAYLOAD',
            'restore:apply-single-file failed: RESTORE_LOCKED'
          )
        }
        throw error
      }
      await writeRestoreJournal(input.rootPath, applyResult.journal)

      const fileOutcome = applyResult.files.find(
        (file) => file.relativePath === input.filePath
      )

      return {
        beforeRestoreCheckpointId: beforeRestoreResult.checkpointId,
        journalStatus: applyResult.journal.status === 'completed' ? 'completed' : 'failed',
        applied: fileOutcome?.applied ?? false
      }
    } finally {
      db.close()
    }
  })
}
