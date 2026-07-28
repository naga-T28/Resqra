import {
  previewCheckpointChangesContract,
  createCheckpointContract,
  listCheckpointsContract,
  getCheckpointDetailContract,
  readCheckpointFileContract
} from '../../shared/ipc-contract/channels/checkpoint'
import { openHistoryDb } from '../db/history-db'
import { previewCheckpointChanges, createCheckpoint } from '../history/create-checkpoint'
import { listCheckpoints, getCheckpointDetail, readFileAtCheckpoint } from '../history/query'
import { registerIpcHandler } from './registry'
import { IpcHandlerError } from './errors'

/** requirements.md 15.4節のチェックポイント作成フローIPC。 */
export function registerCheckpointIpcHandlers(): void {
  registerIpcHandler(previewCheckpointChangesContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      return await previewCheckpointChanges(
        input.rootPath,
        db,
        input.projectId,
        input.changedRelativePaths
      )
    } finally {
      db.close()
    }
  })

  registerIpcHandler(createCheckpointContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const result = await createCheckpoint(input.rootPath, db, {
        projectId: input.projectId,
        title: input.title,
        description: input.description,
        type: input.type,
        taskId: input.taskId,
        researchSessionId: input.researchSessionId,
        createdBy: input.createdBy,
        changedRelativePaths: input.changedRelativePaths
      })
      if (!result.ok) {
        throw new IpcHandlerError('INVALID_PAYLOAD', `checkpoint:create failed: ${result.reason}`)
      }
      return { checkpointId: result.checkpointId, manifestFilePath: result.manifestFilePath }
    } finally {
      db.close()
    }
  })

  registerIpcHandler(listCheckpointsContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const checkpoints = listCheckpoints(db, input.projectId, {
        taskId: input.taskId,
        type: input.type,
        date: input.date
      })
      return { checkpoints }
    } finally {
      db.close()
    }
  })

  registerIpcHandler(getCheckpointDetailContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const detail = getCheckpointDetail(db, input.checkpointId)
      if (!detail) {
        throw new IpcHandlerError('INVALID_PAYLOAD', 'checkpoint:get-detail failed: NOT_FOUND')
      }
      return detail
    } finally {
      db.close()
    }
  })

  registerIpcHandler(readCheckpointFileContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const result = await readFileAtCheckpoint(
        input.rootPath,
        db,
        input.checkpointId,
        input.filePath
      )
      if (!result.ok) {
        throw new IpcHandlerError(
          'INVALID_PAYLOAD',
          `checkpoint:read-file failed: ${result.reason}`
        )
      }
      return { content: result.content }
    } finally {
      db.close()
    }
  })
}
