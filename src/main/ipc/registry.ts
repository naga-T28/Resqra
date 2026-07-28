import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcContract } from '../../shared/ipc-contract/contract'
import type { IpcResult } from '../../shared/types/ipc-result'
import { IpcHandlerError } from './errors'

export type IpcHandler<TRequest, TResponse> = (
  input: TRequest,
  event: IpcMainInvokeEvent
) => TResponse | Promise<TResponse>

/**
 * Rendererからの生の入力をcontract.requestSchemaで検証してからhandlerへ渡し、
 * handlerの戻り値をcontract.responseSchemaで検証してからRendererへ返す。
 * 検証失敗・handler内の例外はいずれもthrowせず、型付きIpcFailureとして返す
 * （Renderer側でPromise rejectとしてではなく、通常の戻り値として扱えるようにするため）。
 */
export function registerIpcHandler<TRequest, TResponse>(
  contract: IpcContract<TRequest, TResponse>,
  handler: IpcHandler<TRequest, TResponse>
): void {
  ipcMain.handle(
    contract.channel,
    async (event, rawInput: unknown): Promise<IpcResult<TResponse>> => {
      const parsedRequest = contract.requestSchema.safeParse(rawInput)
      if (!parsedRequest.success) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PAYLOAD',
            message: parsedRequest.error.message
          }
        }
      }

      try {
        const rawResponse = await handler(parsedRequest.data, event)
        const parsedResponse = contract.responseSchema.safeParse(rawResponse)
        if (!parsedResponse.success) {
          return {
            ok: false,
            error: {
              code: 'INVALID_PAYLOAD',
              message: parsedResponse.error.message
            }
          }
        }
        return { ok: true, data: parsedResponse.data }
      } catch (error) {
        if (error instanceof IpcHandlerError) {
          return { ok: false, error: { code: error.code, message: error.message } }
        }
        return {
          ok: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: error instanceof Error ? error.message : 'Unknown error'
          }
        }
      }
    }
  )
}
