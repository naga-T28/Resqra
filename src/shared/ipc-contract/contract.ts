import type { ZodType } from 'zod'
import { isValidChannelName } from './namespaces'

export interface IpcContract<TRequest, TResponse> {
  readonly channel: string
  readonly requestSchema: ZodType<TRequest>
  readonly responseSchema: ZodType<TResponse>
}

/**
 * チャンネル名がdesign.md 5.1節の名前空間規約に従っているかを作成時に検証する。
 */
export function defineIpcContract<TRequest, TResponse>(
  contract: IpcContract<TRequest, TResponse>
): IpcContract<TRequest, TResponse> {
  if (!isValidChannelName(contract.channel)) {
    throw new Error(`Invalid IPC channel name: "${contract.channel}"`)
  }
  return contract
}
