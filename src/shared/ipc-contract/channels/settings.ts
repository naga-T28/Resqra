import { z } from 'zod'
import { defineIpcContract } from '../contract'
import { SETTINGS_GET_CHANNEL, SETTINGS_UPDATE_CHANNEL } from './settings.channel'

export const THEME_VALUES = ['light', 'dark'] as const
export type ThemeSetting = (typeof THEME_VALUES)[number]

export const LOG_LEVEL_VALUES = ['debug', 'info', 'warn', 'error'] as const
export type LogLevelSetting = (typeof LOG_LEVEL_VALUES)[number]

/** requirements.md 25.1節のグローバル設定（本タスクで扱う8項目）。 */
export const globalSettingsSchema = z.object({
  theme: z.enum(THEME_VALUES),
  language: z.string(),
  fontFamily: z.string(),
  fontSize: z.number(),
  autoSave: z.boolean(),
  defaultAgent: z.string(),
  terminalShell: z.string(),
  logLevel: z.enum(LOG_LEVEL_VALUES)
})

export type GlobalSettingsPayload = z.infer<typeof globalSettingsSchema>

export const getGlobalSettingsRequestSchema = z.object({})

export type GetGlobalSettingsRequest = z.infer<typeof getGlobalSettingsRequestSchema>
export type GetGlobalSettingsResponse = GlobalSettingsPayload

/** グローバル設定取得IPC。 */
export const getGlobalSettingsContract = defineIpcContract({
  channel: SETTINGS_GET_CHANNEL,
  requestSchema: getGlobalSettingsRequestSchema,
  responseSchema: globalSettingsSchema
})

export type UpdateGlobalSettingsRequest = GlobalSettingsPayload
export type UpdateGlobalSettingsResponse = GlobalSettingsPayload

/** グローバル設定保存IPC。TASK-014の原子的書込みを利用する。 */
export const updateGlobalSettingsContract = defineIpcContract({
  channel: SETTINGS_UPDATE_CHANNEL,
  requestSchema: globalSettingsSchema,
  responseSchema: globalSettingsSchema
})
