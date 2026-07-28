import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import {
  createClaudeCodeCliAdapter,
  type ChildProcessLike,
  type SpawnFn
} from '../../../src/main/agent/claude-code-cli-adapter'
import type { AgentOutputEvent, AgentSession } from '../../../src/main/agent/adapter'

// TASK-020の調査結果に基づき、実際のClaude Code CLI起動はコストと環境依存性が高いため、
// ここでは`spawnFn`を注入したフェイクの子プロセスでstream-jsonの実データ形状を再現する。
class FakeChildProcess extends EventEmitter implements ChildProcessLike {
  readonly stdout = new EventEmitter()
  killed = false

  kill(): void {
    this.killed = true
  }
}

const SAMPLE_SESSION: AgentSession = {
  projectId: 'project-1',
  workingDirectory: '/tmp/project-1',
  prompt: '',
  contextFiles: []
}

function createFakeSpawn(): { spawnFn: SpawnFn; child: FakeChildProcess } {
  const child = new FakeChildProcess()
  const spawnFn = vi.fn().mockReturnValue(child) as unknown as SpawnFn
  return { spawnFn, child }
}

describe('createClaudeCodeCliAdapter', () => {
  it('正常系: 既定設定では--output-format stream-jsonと--tools Readで起動する', async () => {
    const { spawnFn, child } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn })
    const handle = await adapter.start(SAMPLE_SESSION)

    const sendPromise = adapter.sendMessage(handle, 'hello')
    child.emit('close', 0)
    await sendPromise

    expect(spawnFn).toHaveBeenCalledWith(
      'claude',
      ['-p', 'hello', '--output-format', 'stream-json', '--verbose', '--tools', 'Read'],
      { cwd: '/tmp/project-1' }
    )
  })

  it('正常系: assistantのtextイベント→result(成功)の順でonOutputへtext, doneが通知される', async () => {
    const { spawnFn, child } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn })
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    adapter.onOutput(handle, (event) => events.push(event))

    const sendPromise = adapter.sendMessage(handle, 'hello')
    const assistantLine = JSON.stringify({
      type: 'assistant',
      message: { content: [{ type: 'text', text: 'こんにちは' }] }
    })
    const resultLine = JSON.stringify({ type: 'result', is_error: false })
    child.stdout.emit('data', Buffer.from(`${assistantLine}\n${resultLine}\n`))
    child.emit('close', 0)
    await sendPromise

    expect(events).toEqual([{ type: 'text', text: 'こんにちは' }, { type: 'done' }])
  })

  it('異常系: resultがis_error:trueの場合、errorイベントとして通知される', async () => {
    const { spawnFn, child } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn })
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    adapter.onOutput(handle, (event) => events.push(event))

    const sendPromise = adapter.sendMessage(handle, 'hello')
    const resultLine = JSON.stringify({
      type: 'result',
      is_error: true,
      errors: ['Reached maximum budget ($0.1)']
    })
    child.stdout.emit('data', Buffer.from(`${resultLine}\n`))
    child.emit('close', 1)
    await sendPromise

    expect(events).toEqual([{ type: 'error', message: 'Reached maximum budget ($0.1)' }])
  })

  it('異常系: 不正なJSON行は無視され、後続の正しい行は処理される', async () => {
    const { spawnFn, child } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn })
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    adapter.onOutput(handle, (event) => events.push(event))

    const sendPromise = adapter.sendMessage(handle, 'hello')
    const resultLine = JSON.stringify({ type: 'result', is_error: false })
    child.stdout.emit('data', Buffer.from(`not-json-at-all\n${resultLine}\n`))
    child.emit('close', 0)
    await sendPromise

    expect(events).toEqual([{ type: 'done' }])
  })

  it('異常系: CLI未インストール（spawnのENOENT）の場合、errorイベントとして通知される', async () => {
    const { spawnFn, child } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn })
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    adapter.onOutput(handle, (event) => events.push(event))

    const sendPromise = adapter.sendMessage(handle, 'hello')
    const error = Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' })
    child.emit('error', error)
    await sendPromise

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'error' })
  })

  it('異常系: cancel後は子プロセスがkillされ、以後のイベントは通知されない', async () => {
    const { spawnFn, child } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn })
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    adapter.onOutput(handle, (event) => events.push(event))

    const sendPromise = adapter.sendMessage(handle, 'hello')
    await adapter.cancel(handle)
    expect(child.killed).toBe(true)

    const resultLine = JSON.stringify({ type: 'result', is_error: false })
    child.stdout.emit('data', Buffer.from(`${resultLine}\n`))
    child.emit('close', 0)
    await sendPromise

    expect(events).toEqual([])
  })

  it('正常系: capabilities()は既定でread-onlyのみを宣言する', () => {
    const { spawnFn } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn })

    expect(adapter.capabilities()).toEqual({
      supportedPermissionModes: ['read-only'],
      supportsStreaming: true
    })
  })

  it('正常系: toolsオプションを指定すると--toolsへカンマ区切りで渡される', async () => {
    const { spawnFn, child } = createFakeSpawn()
    const adapter = createClaudeCodeCliAdapter({ spawnFn, tools: ['Read', 'Grep'] })
    const handle = await adapter.start(SAMPLE_SESSION)

    const sendPromise = adapter.sendMessage(handle, 'hello')
    child.emit('close', 0)
    await sendPromise

    expect(spawnFn).toHaveBeenCalledWith(
      'claude',
      ['-p', 'hello', '--output-format', 'stream-json', '--verbose', '--tools', 'Read,Grep'],
      { cwd: '/tmp/project-1' }
    )
  })
})
