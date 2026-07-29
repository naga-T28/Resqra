import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcMain, BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { registerAgentIpcHandlers } from '../../../src/main/ipc/agent'
import { createMockAgentAdapter } from '../../../src/main/agent/mock-adapter'
import {
  AGENT_START_SESSION_CHANNEL,
  AGENT_SEND_MESSAGE_CHANNEL,
  AGENT_CANCEL_SESSION_CHANNEL
} from '../../../src/shared/ipc-contract/channels/agent.channel'
import type { IpcResult } from '../../../src/shared/types/ipc-result'
import type {
  StartAgentSessionResponse,
  SendAgentMessageResponse,
  CancelAgentSessionResponse
} from '../../../src/shared/ipc-contract/channels/agent'

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn()
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => [])
  }
}))

const fakeEvent = {} as IpcMainInvokeEvent

type HandlerFn<TResponse> = (
  event: IpcMainInvokeEvent,
  rawInput: unknown
) => Promise<IpcResult<TResponse>>

function getHandler<TResponse>(channel: string): HandlerFn<TResponse> {
  const handleMock = vi.mocked(ipcMain.handle)
  const call = handleMock.mock.calls.find(([registeredChannel]) => registeredChannel === channel)
  if (!call) {
    throw new Error(`No handler registered for channel: ${channel}`)
  }
  return call[1] as HandlerFn<TResponse>
}

describe('エージェントセッションIPC（TASK-065）', () => {
  beforeEach(() => {
    vi.mocked(ipcMain.handle).mockClear()
    vi.mocked(BrowserWindow.getAllWindows).mockClear()
    vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([])
    registerAgentIpcHandlers(createMockAgentAdapter())
  })

  afterEach(() => {
    vi.mocked(BrowserWindow.getAllWindows).mockReset()
  })

  it('正常系: セッション開始→メッセージ送信でagent:outputイベントが逐次配信され、キャンセルできる', async () => {
    const sentEvents: unknown[] = []
    const fakeWindow = {
      webContents: { send: vi.fn((_channel, payload) => sentEvents.push(payload)) }
    }
    vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([fakeWindow] as never)

    const startHandler = getHandler<StartAgentSessionResponse>(AGENT_START_SESSION_CHANNEL)
    const startResult = await startHandler(fakeEvent, {
      rootPath: '/tmp/project',
      projectId: 'project-001',
      prompt: '',
      contextFiles: []
    })
    expect(startResult.ok).toBe(true)
    if (!startResult.ok) return
    const handleId = startResult.data.handleId
    expect(typeof handleId).toBe('string')

    const sendHandler = getHandler<SendAgentMessageResponse>(AGENT_SEND_MESSAGE_CHANNEL)
    const sendResult = await sendHandler(fakeEvent, { handleId, message: 'こんにちは' })
    expect(sendResult.ok).toBe(true)

    expect(fakeWindow.webContents.send).toHaveBeenCalled()
    const eventTypes = sentEvents.map(
      (payload) => (payload as { handleId: string; event: { type: string } }).event.type
    )
    expect(eventTypes).toEqual(['text', 'text', 'text', 'edit-proposal', 'done'])
    for (const payload of sentEvents) {
      expect((payload as { handleId: string }).handleId).toBe(handleId)
    }

    const cancelHandler = getHandler<CancelAgentSessionResponse>(AGENT_CANCEL_SESSION_CHANNEL)
    const cancelResult = await cancelHandler(fakeEvent, { handleId })
    expect(cancelResult.ok).toBe(true)
  })

  it('異常系: 存在しないhandleIdへのsendMessageはエラーになる', async () => {
    const sendHandler = getHandler<SendAgentMessageResponse>(AGENT_SEND_MESSAGE_CHANNEL)

    const result = await sendHandler(fakeEvent, { handleId: 'unknown-handle', message: 'hi' })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_PAYLOAD')
    }
  })

  it('異常系: 存在しないhandleIdへのcancelはエラーになる', async () => {
    const cancelHandler = getHandler<CancelAgentSessionResponse>(AGENT_CANCEL_SESSION_CHANNEL)

    const result = await cancelHandler(fakeEvent, { handleId: 'unknown-handle' })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_PAYLOAD')
    }
  })
})
