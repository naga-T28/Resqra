import path from 'node:path'
import {
  listTasksContract,
  suggestTaskIdContract,
  createTaskContract,
  getTaskStartContextContract,
  startTaskContract,
  completeTaskContract,
  getDashboardSummaryContract,
  getMonthlySummaryContract
} from '../../shared/ipc-contract/channels/task'
import { openHistoryDb } from '../db/history-db'
import { rebuildTaskIndex } from '../task/task-index'
import { suggestTaskId, createTask } from '../task/create'
import { getTaskStartContext, startTask } from '../task/start'
import { completeTask } from '../task/complete'
import { buildDashboardSummary } from '../dashboard/aggregate'
import { buildMonthlySummary } from '../calendar/monthly-summary'
import { registerIpcHandler } from './registry'
import { IpcHandlerError } from './errors'

/** requirements.md 10.3〜10.5節のTASK一覧・作成・開始IPC。 */
export function registerTaskIpcHandlers(): void {
  registerIpcHandler(listTasksContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const entries = await rebuildTaskIndex(db, path.join(input.rootPath, 'tasks'))
      return { tasks: entries }
    } finally {
      db.close()
    }
  })

  registerIpcHandler(suggestTaskIdContract, async (input) => {
    const suggestedId = await suggestTaskId(input.rootPath)
    return { suggestedId }
  })

  registerIpcHandler(createTaskContract, async (input) => {
    const result = await createTask(input.rootPath, {
      id: input.id,
      title: input.title,
      slug: input.slug
    })
    if (!result.ok) {
      const code = result.reason === 'OUTSIDE_ROOT' ? 'OUTSIDE_PROJECT' : 'INVALID_PAYLOAD'
      throw new IpcHandlerError(code, `task:create failed: ${result.reason}`)
    }
    return { relativePath: result.relativePath }
  })

  registerIpcHandler(getTaskStartContextContract, async (input) => {
    const result = await getTaskStartContext(input.rootPath, input.taskId)
    if (!result.ok) {
      throw new IpcHandlerError(
        'INVALID_PAYLOAD',
        `task:get-start-context failed: ${result.reason}`
      )
    }
    return result.context
  })

  registerIpcHandler(startTaskContract, async (input) => {
    const result = await startTask(input.rootPath, input.taskId)
    if (!result.ok) {
      throw new IpcHandlerError('INVALID_PAYLOAD', `task:start failed: ${result.reason}`)
    }
    return {}
  })

  registerIpcHandler(completeTaskContract, async (input) => {
    const result = await completeTask(input.rootPath, input.taskId)
    if (!result.ok) {
      throw new IpcHandlerError('INVALID_PAYLOAD', `task:complete failed: ${result.reason}`)
    }
    return {}
  })

  registerIpcHandler(getDashboardSummaryContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      return await buildDashboardSummary(input.rootPath, input.projectId, db)
    } finally {
      db.close()
    }
  })

  registerIpcHandler(getMonthlySummaryContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      return await buildMonthlySummary(input.rootPath, db, input.projectId, input.year, input.month)
    } finally {
      db.close()
    }
  })
}
