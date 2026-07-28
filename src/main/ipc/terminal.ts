import { BrowserWindow } from 'electron'
import {
  createTerminalContract,
  writeTerminalContract,
  resizeTerminalContract,
  killTerminalContract,
  openExternalTerminalContract
} from '../../shared/ipc-contract/channels/terminal'
import {
  TERMINAL_DATA_EVENT_CHANNEL,
  TERMINAL_EXIT_EVENT_CHANNEL
} from '../../shared/ipc-contract/channels/terminal.channel'
import { createPtyManager } from '../terminal/pty-manager'
import { openExternalTerminal } from '../terminal/open-external-terminal'
import { resolveRealPathWithinRoot } from '../security/path-guard'
import { registerIpcHandler } from './registry'
import { IpcHandlerError } from './errors'

/** requirements.md 14章・design.md 9.4節の組み込みターミナルIPC。 */
export function registerTerminalIpcHandlers(): void {
  const ptyManager = createPtyManager()

  ptyManager.onData((sessionId, data) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(TERMINAL_DATA_EVENT_CHANNEL, { sessionId, data })
    }
  })

  ptyManager.onExit((sessionId, exitCode) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(TERMINAL_EXIT_EVENT_CHANNEL, { sessionId, exitCode })
    }
  })

  registerIpcHandler(createTerminalContract, (input) => {
    return ptyManager.create(input.rootPath)
  })

  registerIpcHandler(writeTerminalContract, (input) => {
    const ok = ptyManager.write(input.sessionId, input.data)
    if (!ok) {
      throw new IpcHandlerError('INVALID_PAYLOAD', `terminal:write failed: unknown sessionId`)
    }
    return {}
  })

  registerIpcHandler(resizeTerminalContract, (input) => {
    const ok = ptyManager.resize(input.sessionId, input.cols, input.rows)
    if (!ok) {
      throw new IpcHandlerError('INVALID_PAYLOAD', `terminal:resize failed: unknown sessionId`)
    }
    return {}
  })

  registerIpcHandler(killTerminalContract, (input) => {
    ptyManager.kill(input.sessionId)
    return {}
  })

  registerIpcHandler(openExternalTerminalContract, async (input) => {
    const resolved = await resolveRealPathWithinRoot(input.rootPath, input.relativePath)
    if (!resolved.ok) {
      throw new IpcHandlerError(
        'OUTSIDE_PROJECT',
        `terminal:open-external failed: ${resolved.reason}`
      )
    }
    openExternalTerminal(resolved.absolutePath)
    return {}
  })
}
