import { describe, expect, it, vi, beforeEach } from 'vitest'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { defineIpcContract } from '../../src/shared/ipc-contract/contract'
import { registerIpcHandler } from '../../src/main/ipc/registry'
import { IpcHandlerError } from '../../src/main/ipc/errors'
import type { IpcResult } from '../../src/shared/types/ipc-result'

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn()
  }
}))

const fakeEvent = {} as IpcMainInvokeEvent

const echoContract = defineIpcContract({
  channel: 'app:echo-test',
  requestSchema: z.object({ value: z.string() }),
  responseSchema: z.object({ value: z.string() })
})

type EchoHandlerFn = (
  event: IpcMainInvokeEvent,
  rawInput: unknown
) => Promise<IpcResult<{ value: string }>>

function getRegisteredHandler(): EchoHandlerFn {
  const handleMock = vi.mocked(ipcMain.handle)
  const call = handleMock.mock.calls.find(([channel]) => channel === echoContract.channel)
  if (!call) {
    throw new Error(`No handler registered for channel: ${echoContract.channel}`)
  }
  return call[1] as EchoHandlerFn
}

describe('defineIpcContract', () => {
  it('正常系: design.md 5.1節で定義された名前空間のチャンネル名を受け入れる', () => {
    expect(() =>
      defineIpcContract({
        channel: 'project:list',
        requestSchema: z.void(),
        responseSchema: z.void()
      })
    ).not.toThrow()
  })

  it('異常系: 未定義の名前空間のチャンネル名は拒否される', () => {
    expect(() =>
      defineIpcContract({
        channel: 'unknown:list',
        requestSchema: z.void(),
        responseSchema: z.void()
      })
    ).toThrow(/Invalid IPC channel name/)
  })
})

describe('registerIpcHandler', () => {
  beforeEach(() => {
    vi.mocked(ipcMain.handle).mockClear()
  })

  it('正常系: 有効なペイロードでhandlerが呼ばれ、検証済みレスポンスがok:trueで返る', async () => {
    registerIpcHandler(echoContract, (input) => ({ value: input.value.toUpperCase() }))
    const handle = getRegisteredHandler()

    const result = await handle(fakeEvent, { value: 'hello' })

    expect(result).toEqual({ ok: true, data: { value: 'HELLO' } })
  })

  it('異常系: 不正なペイロード（スキーマ不一致）はhandlerを呼ばずINVALID_PAYLOADを返す', async () => {
    const handlerSpy = vi.fn()
    registerIpcHandler(echoContract, handlerSpy)
    const handle = getRegisteredHandler()

    const result = await handle(fakeEvent, { value: 123 })

    expect(handlerSpy).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_PAYLOAD')
    }
  })

  it('異常系: handlerがIpcHandlerErrorをthrowすると、そのエラーコードがそのまま返る', async () => {
    registerIpcHandler(echoContract, () => {
      throw new IpcHandlerError('OUTSIDE_PROJECT', 'access denied')
    })
    const handle = getRegisteredHandler()

    const result = await handle(fakeEvent, { value: 'hello' })

    expect(result).toEqual({
      ok: false,
      error: { code: 'OUTSIDE_PROJECT', message: 'access denied' }
    })
  })

  it('異常系: handlerが予期しない例外を投げてもrejectせずINTERNAL_ERRORとして返る', async () => {
    registerIpcHandler(echoContract, () => {
      throw new Error('boom')
    })
    const handle = getRegisteredHandler()

    await expect(handle(fakeEvent, { value: 'hello' })).resolves.toEqual({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'boom' }
    })
  })
})
