import { randomUUID } from 'node:crypto'
import { spawn as nodeSpawn } from 'node:child_process'
import type {
  AgentAdapter,
  AgentCapabilities,
  AgentHandle,
  AgentOutputEvent,
  AgentOutputListener,
  AgentSession
} from './adapter'

/**
 * `child_process.spawn`が返すオブジェクトのうち、本アダプタが実際に使う部分だけを
 * 抽出したインターフェース。テストではNode/Electron非依存のフェイク実装を注入できる
 * （TASK-020の調査結果に基づく起動方式をここで実装する）。
 */
export interface ChildProcessLike {
  readonly stdout: { on(event: 'data', listener: (chunk: Buffer) => void): void } | null
  on(event: 'error', listener: (error: NodeJS.ErrnoException) => void): void
  on(event: 'close', listener: (code: number | null) => void): void
  kill(): void
}

export type SpawnFn = (
  command: string,
  args: readonly string[],
  options: { cwd: string }
) => ChildProcessLike

const defaultSpawnFn: SpawnFn = (command, args, options) =>
  nodeSpawn(command, args, options) as unknown as ChildProcessLike

export interface ClaudeCodeCliAdapterOptions {
  /** CLI実行ファイル名またはパス（既定: `claude`）。 */
  readonly executablePath?: string
  /**
   * `--tools`に渡す許可ツール一覧（既定: `['Read']`）。TASK-020の調査結果により、
   * Read限定＋プロンプト指示の組み合わせで、実ファイルを直接編集させずに
   * Unified diffのみを応答として取得できることを確認済み。
   */
  readonly tools?: readonly string[]
  readonly spawnFn?: SpawnFn
}

interface SessionState {
  readonly workingDirectory: string
  readonly listeners: Set<AgentOutputListener>
  cancelled: boolean
  currentChild: ChildProcessLike | null
}

function emit(state: SessionState, event: AgentOutputEvent): void {
  if (state.cancelled) {
    return
  }
  for (const listener of state.listeners) {
    listener(event)
  }
}

interface ClaudeStreamContentBlock {
  readonly type: string
  readonly text?: string
}

interface ClaudeStreamEvent {
  readonly type: string
  readonly is_error?: boolean
  readonly subtype?: string
  readonly errors?: readonly string[]
  readonly message?: { readonly content?: readonly ClaudeStreamContentBlock[] }
}

function parseClaudeStreamLine(line: string): ClaudeStreamEvent | null {
  const trimmed = line.trim()
  if (!trimmed) {
    return null
  }
  try {
    return JSON.parse(trimmed) as ClaudeStreamEvent
  } catch {
    return null
  }
}

function handleClaudeStreamEvent(state: SessionState, event: ClaudeStreamEvent): void {
  if (event.type === 'assistant') {
    for (const block of event.message?.content ?? []) {
      if (block.type === 'text' && typeof block.text === 'string') {
        emit(state, { type: 'text', text: block.text })
      }
    }
    return
  }

  if (event.type === 'result') {
    if (event.is_error) {
      const message =
        event.errors && event.errors.length > 0
          ? event.errors.join(', ')
          : (event.subtype ?? 'Claude Code CLI returned an error')
      emit(state, { type: 'error', message })
    } else {
      emit(state, { type: 'done' })
    }
  }
}

/**
 * MVP最初の実AIエージェント連携（requirements.md 13.1節、design.md 8.2節）。
 * `-p`（非対話モード）でClaude Code CLIを都度起動し、`--output-format stream-json`の
 * イベントを`AgentOutputEvent`へ変換する（TASK-020の調査結果に基づく）。
 */
export function createClaudeCodeCliAdapter(
  options: ClaudeCodeCliAdapterOptions = {}
): AgentAdapter {
  const executablePath = options.executablePath ?? 'claude'
  const tools = options.tools ?? ['Read']
  const spawnFn = options.spawnFn ?? defaultSpawnFn
  const sessions = new Map<string, SessionState>()

  return {
    async start(session: AgentSession): Promise<AgentHandle> {
      const handle: AgentHandle = { id: randomUUID() }
      sessions.set(handle.id, {
        workingDirectory: session.workingDirectory,
        listeners: new Set(),
        cancelled: false,
        currentChild: null
      })
      return handle
    },

    sendMessage(handle: AgentHandle, message: string): Promise<void> {
      const state = sessions.get(handle.id)
      if (!state || state.cancelled) {
        return Promise.resolve()
      }

      return new Promise<void>((resolve) => {
        const child = spawnFn(
          executablePath,
          [
            '-p',
            message,
            '--output-format',
            'stream-json',
            '--verbose',
            '--tools',
            tools.join(',')
          ],
          { cwd: state.workingDirectory }
        )
        state.currentChild = child

        let buffer = ''
        child.stdout?.on('data', (chunk: Buffer) => {
          buffer += chunk.toString('utf-8')
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            const event = parseClaudeStreamLine(line)
            if (event) {
              handleClaudeStreamEvent(state, event)
            }
          }
        })

        child.on('error', (error: NodeJS.ErrnoException) => {
          const message =
            error.code === 'ENOENT'
              ? `Claude Code CLI（${executablePath}）が見つかりません。インストールされているか確認してください。`
              : `Claude Code CLIの起動に失敗しました: ${error.message}`
          emit(state, { type: 'error', message })
          state.currentChild = null
          resolve()
        })

        child.on('close', () => {
          const event = parseClaudeStreamLine(buffer)
          if (event) {
            handleClaudeStreamEvent(state, event)
          }
          state.currentChild = null
          resolve()
        })
      })
    },

    async cancel(handle: AgentHandle): Promise<void> {
      const state = sessions.get(handle.id)
      if (!state) {
        return
      }
      state.cancelled = true
      state.currentChild?.kill()
      state.currentChild = null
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
      // 既定は--tools Read限定のため、実際に保証できるのはRead Only相当のみ。
      // Ask Before Editの構造化パッチ適用ロジックはT-AGENT-040（後続タスク）で実装する。
      return {
        supportedPermissionModes: ['read-only'],
        supportsStreaming: true
      }
    }
  }
}
