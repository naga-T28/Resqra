import { randomUUID } from 'node:crypto'
import type {
  AgentAdapter,
  AgentCapabilities,
  AgentHandle,
  AgentOutputEvent,
  AgentOutputListener
} from './adapter'

// requirements.md 24.3節「開発用モックAIアダプター」。固定シナリオ（疑似ストリーミング
// →疑似編集提案）を返すことで、外部CLI無しに開発・E2Eテストができるようにする。
const MOCK_STREAM_LINES = [
  'モックアダプタが起動しました。',
  'コンテキストファイルを確認しています。',
  '提案する変更を作成しています。'
] as const

const MOCK_EDIT_PROPOSAL_FILE_PATH = 'PROGRESS.md'
const MOCK_EDIT_PROPOSAL_DIFF = '--- a/PROGRESS.md\n+++ b/PROGRESS.md\n@@ -1 +1 @@\n-old\n+new\n'

interface MockSessionState {
  readonly listeners: Set<AgentOutputListener>
  cancelled: boolean
}

function emit(state: MockSessionState, event: AgentOutputEvent): void {
  if (state.cancelled) {
    return
  }
  for (const listener of state.listeners) {
    listener(event)
  }
}

/**
 * 開発用モックアダプタ。`sendMessage`は固定の疑似ストリーミング出力3行の後、
 * 疑似編集提案を1件、最後に`done`を返す（design.md 8.1節、requirements.md 24.3節）。
 */
export function createMockAgentAdapter(): AgentAdapter {
  const sessions = new Map<string, MockSessionState>()

  return {
    async start(): Promise<AgentHandle> {
      const handle: AgentHandle = { id: randomUUID() }
      sessions.set(handle.id, { listeners: new Set(), cancelled: false })
      return handle
    },

    async sendMessage(handle: AgentHandle): Promise<void> {
      const state = sessions.get(handle.id)
      if (!state) {
        return
      }
      for (const line of MOCK_STREAM_LINES) {
        emit(state, { type: 'text', text: line })
      }
      emit(state, {
        type: 'edit-proposal',
        filePath: MOCK_EDIT_PROPOSAL_FILE_PATH,
        diff: MOCK_EDIT_PROPOSAL_DIFF
      })
      emit(state, { type: 'done' })
    },

    async cancel(handle: AgentHandle): Promise<void> {
      const state = sessions.get(handle.id)
      if (!state) {
        return
      }
      state.cancelled = true
    },

    onOutput(handle: AgentHandle, callback: AgentOutputListener): () => void {
      const state = sessions.get(handle.id)
      if (!state) {
        return () => {}
      }
      state.listeners.add(callback)
      return () => state.listeners.delete(callback)
    },

    capabilities(): AgentCapabilities {
      return {
        supportedPermissionModes: [
          'read-only',
          'ask-before-edit',
          'workspace-edit',
          'command-execution'
        ],
        supportsStreaming: true
      }
    }
  }
}
