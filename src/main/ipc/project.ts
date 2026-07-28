import { BrowserWindow, dialog } from 'electron'
import {
  registerProjectContract,
  selectProjectRootFolderContract,
  listProjectsContract,
  deleteProjectContract,
  switchProjectContract,
  getProjectConfigContract,
  updateProtectedPathsContract,
  updateExcludedPathsContract,
  initProjectFromTemplateContract
} from '../../shared/ipc-contract/channels/project'
import { PROJECT_SWITCHED_EVENT_CHANNEL } from '../../shared/ipc-contract/channels/project.channel'
import type { AppDb } from '../db/app-db'
import { registerProject } from '../project/register'
import { listProjects } from '../project/list'
import { deleteProject } from '../project/delete'
import type { ActiveProjectStore } from '../project/active-project'
import { createConfigStore } from '../project/config-store'
import { initializeProjectFromTemplate } from '../project/init-template'
import { registerIpcHandler } from './registry'
import { IpcHandlerError } from './errors'

/**
 * `appDb`と`activeProjectStore`は`src/main/index.ts`（合成ルート）で1つだけ生成し、
 * `registerFsIpcHandlers`（TASK-017のプロジェクト切替時の監視対象張替え）と共有する。
 */
export function registerProjectIpcHandlers(
  appDb: AppDb,
  activeProjectStore: ActiveProjectStore
): void {
  activeProjectStore.onSwitched((event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(PROJECT_SWITCHED_EVENT_CHANNEL, event)
    }
  })

  registerIpcHandler(registerProjectContract, async (input) => {
    const result = await registerProject(input, appDb)
    if (!result.ok) {
      const code =
        result.reason === 'PATH_TRAVERSAL_DETECTED' ? 'OUTSIDE_PROJECT' : 'INVALID_PAYLOAD'
      throw new IpcHandlerError(code, `project:register failed: ${result.reason}`)
    }
    return result.project
  })

  registerIpcHandler(selectProjectRootFolderContract, async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, rootPath: null }
    }
    return { canceled: false, rootPath: result.filePaths[0] }
  })

  registerIpcHandler(listProjectsContract, async () => ({
    projects: await listProjects(appDb)
  }))

  registerIpcHandler(deleteProjectContract, async (input) => {
    const result = await deleteProject(input.id, appDb)
    if (!result.ok) {
      throw new IpcHandlerError('INVALID_PAYLOAD', `project:delete failed: ${result.reason}`)
    }
    return { id: result.id }
  })

  registerIpcHandler(switchProjectContract, async (input) => {
    const result = await activeProjectStore.switchTo(input.id)
    if (!result.ok) {
      throw new IpcHandlerError('INVALID_PAYLOAD', `project:switch failed: ${result.reason}`)
    }
    return result.event
  })

  registerIpcHandler(getProjectConfigContract, (input) =>
    createConfigStore(input.rootPath).readConfig()
  )

  registerIpcHandler(updateProtectedPathsContract, async (input) => {
    const configStore = createConfigStore(input.rootPath)
    const currentConfig = await configStore.readConfig()
    const nextConfig = { ...currentConfig, protectedPaths: input.protectedPaths }
    const result = await configStore.writeConfig(nextConfig)
    if (!result.ok) {
      throw new IpcHandlerError(
        'INVALID_PAYLOAD',
        `project:update-protected-paths failed: ${result.reason}`
      )
    }
    return nextConfig
  })

  registerIpcHandler(updateExcludedPathsContract, async (input) => {
    const configStore = createConfigStore(input.rootPath)
    const currentConfig = await configStore.readConfig()
    const nextConfig = { ...currentConfig, excludedPaths: input.excludedPaths }
    const result = await configStore.writeConfig(nextConfig)
    if (!result.ok) {
      throw new IpcHandlerError(
        'INVALID_PAYLOAD',
        `project:update-excluded-paths failed: ${result.reason}`
      )
    }
    return nextConfig
  })

  registerIpcHandler(initProjectFromTemplateContract, async (input) => {
    const result = await initializeProjectFromTemplate(input.rootPath, input.templateId)
    if (!result.ok) {
      const code = result.reason === 'OUTSIDE_ROOT' ? 'OUTSIDE_PROJECT' : 'INVALID_PAYLOAD'
      throw new IpcHandlerError(
        code,
        `project:init-from-template failed: ${result.reason}${result.failedRelativePath ? ` (${result.failedRelativePath})` : ''}`
      )
    }
    return { createdRelativePaths: result.createdRelativePaths }
  })
}
