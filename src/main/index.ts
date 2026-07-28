import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { appPingContract } from '../shared/ipc-contract/channels/app'
import { registerIpcHandler } from './ipc/registry'
import { registerProjectIpcHandlers } from './ipc/project'
import { registerFsIpcHandlers } from './ipc/fs'
import { registerTerminalIpcHandlers } from './ipc/terminal'
import { registerSettingsIpcHandlers } from './ipc/settings'
import { registerTaskIpcHandlers } from './ipc/task'
import { registerCheckpointIpcHandlers } from './ipc/checkpoint'
import { registerRestoreIpcHandlers } from './ipc/restore'
import { registerAgentIpcHandlers } from './ipc/agent'
import { registerSearchIpcHandlers } from './ipc/search'
import { createAppDb, getDefaultAppDbFilePath } from './db/app-db'
import { createActiveProjectStore } from './project/active-project'

function registerAppIpcHandlers(): void {
  registerIpcHandler(appPingContract, (input) => ({ echo: input.echo, pong: true }))
}

function createMainWindow(): BrowserWindow {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}

void app.whenReady().then(() => {
  const appDb = createAppDb(getDefaultAppDbFilePath())
  const activeProjectStore = createActiveProjectStore(appDb)

  registerAppIpcHandlers()
  registerProjectIpcHandlers(appDb, activeProjectStore)
  registerFsIpcHandlers(appDb, activeProjectStore)
  registerTerminalIpcHandlers()
  registerSettingsIpcHandlers()
  registerTaskIpcHandlers()
  registerCheckpointIpcHandlers()
  registerRestoreIpcHandlers()
  registerAgentIpcHandlers()
  registerSearchIpcHandlers()
  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
