import { z } from 'zod'
import { defineIpcContract } from '../contract'
import { APP_PING_CHANNEL } from './app.channel'

export const appPingRequestSchema = z.object({
  echo: z.string()
})

export const appPingResponseSchema = z.object({
  echo: z.string(),
  pong: z.literal(true)
})

export type AppPingRequest = z.infer<typeof appPingRequestSchema>
export type AppPingResponse = z.infer<typeof appPingResponseSchema>

/**
 * IPC基盤の動作確認用サンプルチャンネル。個別ドメインのハンドラは各機能タスクで追加する。
 * Main側（registerIpcHandler）でのみ使用する。Preloadはapp.channel.tsの定数のみを使う。
 */
export const appPingContract = defineIpcContract({
  channel: APP_PING_CHANNEL,
  requestSchema: appPingRequestSchema,
  responseSchema: appPingResponseSchema
})
