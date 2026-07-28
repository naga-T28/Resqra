import { randomUUID } from 'node:crypto'
import * as pty from 'node-pty'

export interface PtySessionInfo {
  readonly sessionId: string
  readonly cwd: string
}

export type PtyDataListener = (sessionId: string, data: string) => void
export type PtyExitListener = (sessionId: string, exitCode: number) => void

export interface PtyManager {
  /** シェルプロセスを起動する。`cwd`は開始位置であり、セキュリティ境界としては扱わない。 */
  create(cwd: string): PtySessionInfo
  write(sessionId: string, data: string): boolean
  resize(sessionId: string, cols: number, rows: number): boolean
  kill(sessionId: string): boolean
  onData(listener: PtyDataListener): () => void
  onExit(listener: PtyExitListener): () => void
}

const DEFAULT_COLS = 80
const DEFAULT_ROWS = 24

function resolveShell(): string {
  if (process.platform === 'win32') {
    return process.env['COMSPEC'] ?? 'powershell.exe'
  }
  return process.env['SHELL'] ?? '/bin/bash'
}

/**
 * 一部のシェル設定（iTerm2のシェル統合等によるセッション復元スクリプト等）は、
 * ログインシェルの起動スクリプト内で独自に`cd`を実行し、`pty.spawn`の`cwd`
 * オプションを上書きしてしまうことが実機検証で判明した。起動直後に明示的な`cd`を
 * 送出することで、意図したディレクトリを起点にする（design.md 9.4節）。
 */
function buildForceCwdCommand(cwd: string): string {
  const escaped = cwd.replace(/"/g, '\\"')
  return `cd "${escaped}"\r`
}

/**
 * requirements.md 14章・design.md 9.4節の組み込みターミナル。TASK-027で確認したとおり
 * `node-pty`はN-API採用でElectron向けの再ビルドを要さない。
 *
 * design.md 9.4節: `cwd`はシェルプロセスの開始位置に過ぎず、プロジェクト外アクセスを
 * 防止するセキュリティ境界ではない。ターミナル内で`cd`等によりプロジェクト外へ
 * 移動することを妨げる意図はなく、パス検証（`path-guard.ts`等）は本モジュールでは行わない。
 */
export function createPtyManager(): PtyManager {
  const sessions = new Map<string, pty.IPty>()
  const dataListeners = new Set<PtyDataListener>()
  const exitListeners = new Set<PtyExitListener>()

  return {
    create(cwd: string): PtySessionInfo {
      const sessionId = randomUUID()
      const ptyProcess = pty.spawn(resolveShell(), [], {
        name: 'xterm-color',
        cols: DEFAULT_COLS,
        rows: DEFAULT_ROWS,
        cwd,
        env: process.env as { [key: string]: string }
      })

      ptyProcess.onData((data) => {
        for (const listener of dataListeners) {
          listener(sessionId, data)
        }
      })
      ptyProcess.onExit(({ exitCode }) => {
        sessions.delete(sessionId)
        for (const listener of exitListeners) {
          listener(sessionId, exitCode)
        }
      })

      sessions.set(sessionId, ptyProcess)
      ptyProcess.write(buildForceCwdCommand(cwd))
      return { sessionId, cwd }
    },

    write(sessionId: string, data: string): boolean {
      const ptyProcess = sessions.get(sessionId)
      if (!ptyProcess) {
        return false
      }
      ptyProcess.write(data)
      return true
    },

    resize(sessionId: string, cols: number, rows: number): boolean {
      const ptyProcess = sessions.get(sessionId)
      if (!ptyProcess) {
        return false
      }
      ptyProcess.resize(cols, rows)
      return true
    },

    kill(sessionId: string): boolean {
      const ptyProcess = sessions.get(sessionId)
      if (!ptyProcess) {
        return false
      }
      ptyProcess.kill()
      sessions.delete(sessionId)
      return true
    },

    onData(listener: PtyDataListener): () => void {
      dataListeners.add(listener)
      return () => dataListeners.delete(listener)
    },

    onExit(listener: PtyExitListener): () => void {
      exitListeners.add(listener)
      return () => exitListeners.delete(listener)
    }
  }
}
