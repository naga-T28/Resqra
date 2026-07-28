import { z } from 'zod'
import { defineIpcContract } from '../contract'
import {
  TERMINAL_CREATE_CHANNEL,
  TERMINAL_WRITE_CHANNEL,
  TERMINAL_RESIZE_CHANNEL,
  TERMINAL_KILL_CHANNEL,
  TERMINAL_OPEN_EXTERNAL_CHANNEL
} from './terminal.channel'

export const createTerminalRequestSchema = z.object({
  rootPath: z.string().min(1)
})

export const createTerminalResponseSchema = z.object({
  sessionId: z.string(),
  cwd: z.string()
})

export type CreateTerminalRequest = z.infer<typeof createTerminalRequestSchema>
export type CreateTerminalResponse = z.infer<typeof createTerminalResponseSchema>

/**
 * 組み込みターミナルの起動IPC（requirements.md 14章、design.md 9.4節）。
 * `rootPath`はシェルプロセスの開始位置（cwd）としてのみ使い、セキュリティ境界とは扱わない。
 */
export const createTerminalContract = defineIpcContract({
  channel: TERMINAL_CREATE_CHANNEL,
  requestSchema: createTerminalRequestSchema,
  responseSchema: createTerminalResponseSchema
})

export const writeTerminalRequestSchema = z.object({
  sessionId: z.string().min(1),
  data: z.string()
})

export const writeTerminalResponseSchema = z.object({})

export type WriteTerminalRequest = z.infer<typeof writeTerminalRequestSchema>
export type WriteTerminalResponse = z.infer<typeof writeTerminalResponseSchema>

/** ターミナルへの入力送信IPC。 */
export const writeTerminalContract = defineIpcContract({
  channel: TERMINAL_WRITE_CHANNEL,
  requestSchema: writeTerminalRequestSchema,
  responseSchema: writeTerminalResponseSchema
})

export const resizeTerminalRequestSchema = z.object({
  sessionId: z.string().min(1),
  cols: z.number().int().positive(),
  rows: z.number().int().positive()
})

export const resizeTerminalResponseSchema = z.object({})

export type ResizeTerminalRequest = z.infer<typeof resizeTerminalRequestSchema>
export type ResizeTerminalResponse = z.infer<typeof resizeTerminalResponseSchema>

/** ターミナルのリサイズIPC。 */
export const resizeTerminalContract = defineIpcContract({
  channel: TERMINAL_RESIZE_CHANNEL,
  requestSchema: resizeTerminalRequestSchema,
  responseSchema: resizeTerminalResponseSchema
})

export const killTerminalRequestSchema = z.object({
  sessionId: z.string().min(1)
})

export const killTerminalResponseSchema = z.object({})

export type KillTerminalRequest = z.infer<typeof killTerminalRequestSchema>
export type KillTerminalResponse = z.infer<typeof killTerminalResponseSchema>

/** ターミナルの終了IPC。 */
export const killTerminalContract = defineIpcContract({
  channel: TERMINAL_KILL_CHANNEL,
  requestSchema: killTerminalRequestSchema,
  responseSchema: killTerminalResponseSchema
})

export const openExternalTerminalRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string()
})

export const openExternalTerminalResponseSchema = z.object({})

export type OpenExternalTerminalRequest = z.infer<typeof openExternalTerminalRequestSchema>
export type OpenExternalTerminalResponse = z.infer<typeof openExternalTerminalResponseSchema>

/** OS標準ターミナルで開くIPC（requirements.md 14章）。 */
export const openExternalTerminalContract = defineIpcContract({
  channel: TERMINAL_OPEN_EXTERNAL_CHANNEL,
  requestSchema: openExternalTerminalRequestSchema,
  responseSchema: openExternalTerminalResponseSchema
})

// Main→Rendererへのプッシュ通知payload。terminal:data/terminal:exitはipcMain.handleの
// 契約を持たないため、defineIpcContractではなくスキーマのみを公開する（fs:changedと同様）。
export const terminalDataEventSchema = z.object({
  sessionId: z.string(),
  data: z.string()
})

export type TerminalDataEvent = z.infer<typeof terminalDataEventSchema>

export const terminalExitEventSchema = z.object({
  sessionId: z.string(),
  exitCode: z.number()
})

export type TerminalExitEvent = z.infer<typeof terminalExitEventSchema>
