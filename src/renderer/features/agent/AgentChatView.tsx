import { useEffect, useRef, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { AgentOutputEventWithHandle } from '../../../shared/ipc-contract/channels/agent'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

interface EditProposalEntry {
  readonly filePath: string
  readonly diff: string
}

export interface AgentChatViewProps {
  readonly rootPath: string
  readonly projectId: string
  readonly contextFiles: readonly string[]
}

/**
 * requirements.md 5.4節のAIチャットUI（TASK-066）。TASK-065の`agent:*` IPCを操作し、
 * プロンプト送信・逐次出力表示・キャンセルを行う。マウント時には`agent:start-session`を
 * 呼ばず、ユーザーが最初のプロンプトを送信した時点で開始する（`TerminalView.tsx`の
 * `sessionIdRef`パターンに倣い、`agent:output`のフィルタ用に`handleIdRef`を使う）。
 * 右AIパネルへの実際の組み込み（TASK-067）・コンテキストファイル一覧との統合自体は対象外。
 *
 * `agent:start-session`は`AgentAdapter.start()`にプロンプトを渡すのみでエージェントへは
 * 送信しない（`MockAgentAdapter`/`ClaudeCodeCliAdapter`いずれも`sendMessage()`側でのみ
 * 実際の出力を生成する）ため、初回送信時はセッション開始に続けて`agent:send-message`も
 * 呼び出す（2026-07-28コードレビューFIX-008対応。以前はセッション開始のみで初回メッセージが
 * 一切エージェントへ届かなかった）。
 */
export function AgentChatView(props: AgentChatViewProps): JSX.Element {
  const [handleId, setHandleId] = useState<string | null>(null)
  const [textLog, setTextLog] = useState<readonly string[]>([])
  const [editProposals, setEditProposals] = useState<readonly EditProposalEntry[]>([])
  const [promptInput, setPromptInput] = useState('')
  const [isCanceled, setIsCanceled] = useState(false)
  // 応答待ち状態（2026-07-28コードレビューFIX-010対応）。送信中は多重送信を禁止し、
  // `done`/`error`イベント受信または送信失敗で解除する。
  const [isBusy, setIsBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const handleIdRef = useRef<string | null>(null)
  const canceledRef = useRef(false)

  useEffect(() => {
    return window.resqra.agent.onOutput((payload: AgentOutputEventWithHandle) => {
      if (payload.handleId !== handleIdRef.current || canceledRef.current) {
        return
      }
      const event = payload.event
      if (event.type === 'text') {
        setTextLog((previous) => [...previous, event.text])
      } else if (event.type === 'edit-proposal') {
        setEditProposals((previous) => [
          ...previous,
          { filePath: event.filePath, diff: event.diff }
        ])
      } else if (event.type === 'done') {
        setIsBusy(false)
      } else if (event.type === 'error') {
        setErrorMessage(event.message)
        setIsBusy(false)
      }
    })
  }, [])

  async function handleSend(): Promise<void> {
    const message = promptInput.trim()
    if (!message || isBusy || isCanceled) {
      return
    }
    setErrorMessage(null)
    setPromptInput('')
    setIsBusy(true)

    if (!handleIdRef.current) {
      const startResult = await window.resqra.agent.startSession({
        rootPath: props.rootPath,
        projectId: props.projectId,
        prompt: message,
        contextFiles: [...props.contextFiles]
      })
      if (!startResult.ok) {
        setErrorMessage(startResult.error.message)
        setIsBusy(false)
        return
      }
      handleIdRef.current = startResult.data.handleId
      setHandleId(startResult.data.handleId)

      const sendResult = await window.resqra.agent.sendMessage({
        handleId: startResult.data.handleId,
        message
      })
      if (!sendResult.ok) {
        setErrorMessage(sendResult.error.message)
        setIsBusy(false)
      }
      return
    }

    const result = await window.resqra.agent.sendMessage({
      handleId: handleIdRef.current,
      message
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      setIsBusy(false)
    }
  }

  async function handleCancel(): Promise<void> {
    if (!handleIdRef.current) {
      return
    }
    const result = await window.resqra.agent.cancelSession({ handleId: handleIdRef.current })
    canceledRef.current = true
    setIsCanceled(true)
    setIsBusy(false)
    if (!result.ok) {
      setErrorMessage(result.error.message)
    }
  }

  return (
    <div data-testid="agent-chat-view">
      <ul data-testid="agent-chat-log">
        {textLog.map((text, index) => (
          <li key={index}>{text}</li>
        ))}
      </ul>
      {editProposals.length > 0 && (
        <ul data-testid="agent-chat-edit-proposals">
          {editProposals.map((proposal, index) => (
            <li key={index} data-testid="agent-chat-edit-proposal">
              <p data-testid="agent-chat-edit-proposal-path">{proposal.filePath}</p>
              <pre data-testid="agent-chat-edit-proposal-diff">{proposal.diff}</pre>
            </li>
          ))}
        </ul>
      )}
      {errorMessage && (
        <p role="alert" data-testid="agent-chat-error">
          {errorMessage}
        </p>
      )}
      {isBusy && <p data-testid="agent-chat-busy">応答を待っています...</p>}
      {isCanceled && <p data-testid="agent-chat-canceled">キャンセルしました</p>}
      <label>
        プロンプト
        <input
          data-testid="agent-chat-prompt-input"
          value={promptInput}
          onChange={(event) => setPromptInput(event.target.value)}
          disabled={isCanceled || isBusy}
        />
      </label>
      <button
        type="button"
        data-testid="agent-chat-send-button"
        onClick={() => void handleSend()}
        disabled={isCanceled || isBusy || promptInput.trim().length === 0}
      >
        送信
      </button>
      {handleId && !isCanceled && (
        <button
          type="button"
          data-testid="agent-chat-cancel-button"
          onClick={() => void handleCancel()}
        >
          キャンセル
        </button>
      )}
    </div>
  )
}
