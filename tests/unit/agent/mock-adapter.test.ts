import { describe, expect, it } from 'vitest'
import type { AgentOutputEvent, AgentSession } from '../../../src/main/agent/adapter'
import { createMockAgentAdapter } from '../../../src/main/agent/mock-adapter'

const SAMPLE_SESSION: AgentSession = {
  projectId: 'project-1',
  workingDirectory: '/tmp/project-1',
  prompt: '現在の状況を要約してください',
  contextFiles: ['PROGRESS.md']
}

describe('createMockAgentAdapter', () => {
  it('正常系: startを呼び出すとidを持つAgentHandleが返る', async () => {
    const adapter = createMockAgentAdapter()

    const handle = await adapter.start(SAMPLE_SESSION)

    expect(typeof handle.id).toBe('string')
    expect(handle.id.length).toBeGreaterThan(0)
  })

  it('正常系: sendMessage後、onOutputで疑似ストリーミング→疑似編集提案→doneの順に受け取れる', async () => {
    const adapter = createMockAgentAdapter()
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    adapter.onOutput(handle, (event) => events.push(event))

    await adapter.sendMessage(handle, 'hello')

    expect(events).toEqual([
      { type: 'text', text: 'モックアダプタが起動しました。' },
      { type: 'text', text: 'コンテキストファイルを確認しています。' },
      { type: 'text', text: '提案する変更を作成しています。' },
      {
        type: 'edit-proposal',
        filePath: 'PROGRESS.md',
        diff: '--- a/PROGRESS.md\n+++ b/PROGRESS.md\n@@ -1 +1 @@\n-old\n+new\n'
      },
      { type: 'done' }
    ])
  })

  it('正常系: onOutputが返す購読解除関数を呼ぶと、以後そのコールバックは呼ばれない', async () => {
    const adapter = createMockAgentAdapter()
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    const unsubscribe = adapter.onOutput(handle, (event) => events.push(event))

    unsubscribe()
    await adapter.sendMessage(handle, 'hello')

    expect(events).toEqual([])
  })

  it('正常系: capabilitiesは4段階すべての権限モードとストリーミング対応を宣言する', () => {
    const adapter = createMockAgentAdapter()

    expect(adapter.capabilities()).toEqual({
      supportedPermissionModes: [
        'read-only',
        'ask-before-edit',
        'workspace-edit',
        'command-execution'
      ],
      supportsStreaming: true
    })
  })

  it('異常系: cancelを呼び出すと、それ以降onOutputのコールバックが呼ばれなくなる', async () => {
    const adapter = createMockAgentAdapter()
    const handle = await adapter.start(SAMPLE_SESSION)
    const events: AgentOutputEvent[] = []
    adapter.onOutput(handle, (event) => events.push(event))

    await adapter.cancel(handle)
    await adapter.sendMessage(handle, 'hello after cancel')

    expect(events).toEqual([])
  })

  it('異常系: 存在しないハンドルに対してcancel/sendMessage/onOutputを呼んでもエラーにならない', async () => {
    const adapter = createMockAgentAdapter()
    const unknownHandle = { id: 'does-not-exist' }

    await expect(adapter.cancel(unknownHandle)).resolves.toBeUndefined()
    await expect(adapter.sendMessage(unknownHandle, 'hello')).resolves.toBeUndefined()
    expect(() => adapter.onOutput(unknownHandle, () => {})).not.toThrow()
  })
})
