import { spawn } from 'node:child_process'

/**
 * requirements.md 14章の「OS標準ターミナルで開く」機能。design.md 9.4節と同様、
 * 起動先ディレクトリは開始位置に過ぎずセキュリティ境界ではない。
 * Linux環境は配布ディストリビューションによりターミナルエミュレータが異なるため、
 * 主要な候補（`x-terminal-emulator`）にのみ対応する（未解決事項参照）。
 */
export function openExternalTerminal(cwd: string): void {
  if (process.platform === 'darwin') {
    spawn('open', ['-a', 'Terminal', cwd], { detached: true, stdio: 'ignore' }).unref()
    return
  }
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', 'cmd.exe'], { cwd, detached: true, stdio: 'ignore' }).unref()
    return
  }
  spawn('x-terminal-emulator', [], { cwd, detached: true, stdio: 'ignore' }).unref()
}
