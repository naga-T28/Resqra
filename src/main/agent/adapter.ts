/**
 * AIエージェントをプロバイダー差し替え可能にする抽象（requirements.md 13.1節、design.md 8.1節）。
 * MVPでは開発用モックアダプタ（本タスク）と、TASK-020の調査結果を踏まえた
 * `ClaudeCodeCliAdapter`（後続タスク）が、この同じインターフェースを実装する。
 */
export interface AgentSession {
  readonly projectId: string
  readonly workingDirectory: string
  readonly prompt: string
  readonly contextFiles: readonly string[]
}

export interface AgentHandle {
  readonly id: string
}

export type AgentOutputEvent =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'edit-proposal'; readonly filePath: string; readonly diff: string }
  | { readonly type: 'done' }
  | { readonly type: 'error'; readonly message: string }

export type AgentOutputListener = (event: AgentOutputEvent) => void

// requirements.md 13.4節の4段階の権限モード。design.md 8.3節はアダプタごとに
// 保証できるモードが異なりうるとしているため、capabilities()で宣言させる。
export type AgentPermissionMode =
  'read-only' | 'ask-before-edit' | 'workspace-edit' | 'command-execution'

export interface AgentCapabilities {
  readonly supportedPermissionModes: readonly AgentPermissionMode[]
  readonly supportsStreaming: boolean
}

export interface AgentAdapter {
  start(session: AgentSession): Promise<AgentHandle>
  sendMessage(handle: AgentHandle, message: string): Promise<void>
  cancel(handle: AgentHandle): Promise<void>
  /** 逐次出力を購読する。戻り値の関数を呼ぶと購読解除される。 */
  onOutput(handle: AgentHandle, callback: AgentOutputListener): () => void
  capabilities(): AgentCapabilities
}
