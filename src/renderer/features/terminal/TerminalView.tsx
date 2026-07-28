import { useEffect, useRef, useState, type JSX } from 'react'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface TerminalViewProps {
  readonly rootPath: string
}

const TERMINAL_COLS = 80
const TERMINAL_ROWS = 24

/**
 * requirements.md 14章・design.md 9.4節の組み込みターミナル。`rootPath`はシェルの
 * 開始位置（cwd）としてのみ使う。xterm.js（v6）には選択時自動コピーの組み込みオプションが
 * ないため、`onSelectionChange`で選択内容を`navigator.clipboard`へ書き込む。
 * 貼り付けはxterm.jsの既定の`paste`イベント処理（隠しtextarea経由）をそのまま利用する。
 */
export function TerminalView(props: TerminalViewProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function start(): Promise<void> {
      const result = await window.resqra.terminal.create({ rootPath: props.rootPath })
      if (cancelled || !containerRef.current) {
        return
      }
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }

      const term = new Terminal({ cols: TERMINAL_COLS, rows: TERMINAL_ROWS })
      term.open(containerRef.current)
      term.onData((data) => {
        void window.resqra.terminal.write({ sessionId: result.data.sessionId, data })
      })
      term.onSelectionChange(() => {
        const selection = term.getSelection()
        if (selection) {
          void navigator.clipboard.writeText(selection)
        }
      })

      terminalRef.current = term
      sessionIdRef.current = result.data.sessionId
    }

    const unsubscribeData = window.resqra.terminal.onData((event) => {
      if (event.sessionId === sessionIdRef.current) {
        terminalRef.current?.write(event.data)
      }
    })
    const unsubscribeExit = window.resqra.terminal.onExit((event) => {
      if (event.sessionId === sessionIdRef.current) {
        terminalRef.current?.write('\r\n[プロセスが終了しました]\r\n')
      }
    })

    void start()

    return () => {
      cancelled = true
      unsubscribeData()
      unsubscribeExit()
      if (sessionIdRef.current) {
        void window.resqra.terminal.kill({ sessionId: sessionIdRef.current })
      }
      terminalRef.current?.dispose()
      terminalRef.current = null
      sessionIdRef.current = null
    }
  }, [props.rootPath])

  return (
    <div data-testid="terminal-view">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <div ref={containerRef} />
    </div>
  )
}
