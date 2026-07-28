import { BrowserWindow } from 'electron'
import {
  listDirectoryContract,
  createEntryContract,
  renameEntryContract,
  duplicateEntryContract,
  deleteEntryContract,
  revealInFileManagerContract,
  readFileContract,
  writeFileContract,
  addFavoriteContract,
  removeFavoriteContract,
  listFavoritesContract,
  ensureDailyNoteContract
} from '../../shared/ipc-contract/channels/fs'
import { FS_CHANGED_EVENT_CHANNEL } from '../../shared/ipc-contract/channels/fs.channel'
import { listDirectory } from '../fs/tree'
import {
  createEntry,
  renameEntry,
  duplicateEntry,
  deleteEntry,
  revealInFileManager,
  type OperationFailure
} from '../fs/operations'
import { readFileContent, writeFileContent } from '../fs/file-content'
import { createFavoritesStore } from '../fs/favorites'
import { ensureDailyNote } from '../fs/daily-note'
import { createProjectWatcher, type ProjectWatcher } from '../fs/watcher'
import type { AppDb } from '../db/app-db'
import type { ActiveProjectStore } from '../project/active-project'
import { registerIpcHandler } from './registry'
import { IpcHandlerError, type IpcErrorCode } from './errors'

function mapOperationFailureCode(reason: OperationFailure['reason']): IpcErrorCode {
  if (reason === 'OUTSIDE_ROOT') return 'OUTSIDE_PROJECT'
  if (reason === 'ALREADY_EXISTS') return 'FILE_CONFLICT'
  return 'INVALID_PAYLOAD'
}

/**
 * `appDb`/`activeProjectStore`は`src/main/index.ts`（合成ルート）で生成された
 * 単一インスタンスを共有する（`registerProjectIpcHandlers`と同じインスタンス）。
 * プロジェクト切替のたびに監視対象を張り替える（design.md 2.2節、requirements.md 6.3節）。
 */
export function registerFsIpcHandlers(appDb: AppDb, activeProjectStore: ActiveProjectStore): void {
  let currentWatcher: ProjectWatcher | null = null
  const favoritesStore = createFavoritesStore()

  async function switchWatcher(projectId: string | null): Promise<void> {
    if (currentWatcher) {
      await currentWatcher.close()
      currentWatcher = null
    }
    if (!projectId) {
      return
    }
    const projects = await appDb.listProjects()
    const project = projects.find((candidate) => candidate.id === projectId)
    if (!project) {
      return
    }
    const watcher = await createProjectWatcher(project.rootPath)
    watcher.onChanged((event) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.send(FS_CHANGED_EVENT_CHANNEL, event)
      }
    })
    currentWatcher = watcher
  }

  activeProjectStore.onSwitched((event) => {
    void switchWatcher(event.activeProjectId)
  })

  registerIpcHandler(listDirectoryContract, async (input) => {
    const result = await listDirectory(input.rootPath, input.relativePath)
    if (!result.ok) {
      const code = result.reason === 'OUTSIDE_ROOT' ? 'OUTSIDE_PROJECT' : 'INVALID_PAYLOAD'
      throw new IpcHandlerError(code, `fs:list-directory failed: ${result.reason}`)
    }
    return { entries: result.entries }
  })

  registerIpcHandler(createEntryContract, async (input) => {
    const result = await createEntry(input.rootPath, input.relativePath, input.type)
    if (!result.ok) {
      throw new IpcHandlerError(
        mapOperationFailureCode(result.reason),
        `fs:create-entry failed: ${result.reason}`
      )
    }
    return {}
  })

  registerIpcHandler(renameEntryContract, async (input) => {
    const result = await renameEntry(input.rootPath, input.fromRelativePath, input.toRelativePath)
    if (!result.ok) {
      throw new IpcHandlerError(
        mapOperationFailureCode(result.reason),
        `fs:rename-entry failed: ${result.reason}`
      )
    }
    return {}
  })

  registerIpcHandler(duplicateEntryContract, async (input) => {
    const result = await duplicateEntry(input.rootPath, input.relativePath)
    if (!result.ok) {
      throw new IpcHandlerError(
        mapOperationFailureCode(result.reason),
        `fs:duplicate-entry failed: ${result.reason}`
      )
    }
    return { relativePath: result.relativePath }
  })

  registerIpcHandler(deleteEntryContract, async (input) => {
    const result = await deleteEntry(input.rootPath, input.relativePath)
    if (!result.ok) {
      throw new IpcHandlerError(
        mapOperationFailureCode(result.reason),
        `fs:delete-entry failed: ${result.reason}`
      )
    }
    return {}
  })

  registerIpcHandler(revealInFileManagerContract, async (input) => {
    const result = await revealInFileManager(input.rootPath, input.relativePath)
    if (!result.ok) {
      throw new IpcHandlerError(
        mapOperationFailureCode(result.reason),
        `fs:reveal-in-file-manager failed: ${result.reason}`
      )
    }
    return {}
  })

  registerIpcHandler(readFileContract, async (input) => {
    const result = await readFileContent(input.rootPath, input.relativePath)
    if (!result.ok) {
      const code = result.reason === 'OUTSIDE_ROOT' ? 'OUTSIDE_PROJECT' : 'INVALID_PAYLOAD'
      throw new IpcHandlerError(code, `fs:read-file failed: ${result.reason}`)
    }
    return { content: result.content }
  })

  registerIpcHandler(writeFileContract, async (input) => {
    const result = await writeFileContent(input.rootPath, input.relativePath, input.content)
    if (!result.ok) {
      const code = result.reason === 'OUTSIDE_ROOT' ? 'OUTSIDE_PROJECT' : 'INVALID_PAYLOAD'
      throw new IpcHandlerError(code, `fs:write-file failed: ${result.reason}`)
    }
    return {}
  })

  registerIpcHandler(addFavoriteContract, (input) => {
    favoritesStore.add(input.rootPath, input.relativePath)
    return {}
  })

  registerIpcHandler(removeFavoriteContract, (input) => {
    favoritesStore.remove(input.rootPath, input.relativePath)
    return {}
  })

  registerIpcHandler(listFavoritesContract, (input) => {
    return { relativePaths: favoritesStore.list(input.rootPath) }
  })

  registerIpcHandler(ensureDailyNoteContract, async (input) => {
    const result = await ensureDailyNote(input.rootPath, input.date)
    if (!result.ok) {
      const code = result.reason === 'OUTSIDE_ROOT' ? 'OUTSIDE_PROJECT' : 'INVALID_PAYLOAD'
      throw new IpcHandlerError(code, `fs:ensure-daily-note failed: ${result.reason}`)
    }
    return { relativePath: result.relativePath, created: result.created }
  })
}
