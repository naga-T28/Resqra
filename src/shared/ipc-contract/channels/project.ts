import { z } from 'zod'
import { defineIpcContract } from '../contract'
import {
  PROJECT_DELETE_CHANNEL,
  PROJECT_GET_CONFIG_CHANNEL,
  PROJECT_LIST_CHANNEL,
  PROJECT_REGISTER_CHANNEL,
  PROJECT_SELECT_ROOT_FOLDER_CHANNEL,
  PROJECT_SWITCH_CHANNEL,
  PROJECT_UPDATE_PROTECTED_PATHS_CHANNEL,
  PROJECT_UPDATE_EXCLUDED_PATHS_CHANNEL,
  PROJECT_INIT_FROM_TEMPLATE_CHANNEL
} from './project.channel'

export const registerProjectRequestSchema = z.object({
  name: z.string().min(1),
  rootPath: z.string().min(1),
  description: z.string().optional(),
  color: z.string().optional(),
  defaultAgent: z.string().min(1),
  useBuiltInHistory: z.boolean(),
  protectedPaths: z.array(z.string()).optional(),
  primaryManagementFilePaths: z.array(z.string()).optional()
})

export const projectRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  rootPath: z.string(),
  description: z.string(),
  color: z.string(),
  defaultAgent: z.string(),
  useBuiltInHistory: z.boolean(),
  protectedPaths: z.array(z.string()),
  primaryManagementFilePaths: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string()
})

export type RegisterProjectRequest = z.infer<typeof registerProjectRequestSchema>
export type RegisterProjectResponse = z.infer<typeof projectRecordSchema>

/**
 * プロジェクト登録IPC（requirements.md 6.1節）。Main側でのみ使用する。
 * Preloadはproject.channel.tsの定数のみを使う。
 */
export const registerProjectContract = defineIpcContract({
  channel: PROJECT_REGISTER_CHANNEL,
  requestSchema: registerProjectRequestSchema,
  responseSchema: projectRecordSchema
})

export const selectProjectRootFolderRequestSchema = z.object({})

export const selectProjectRootFolderResponseSchema = z.object({
  canceled: z.boolean(),
  rootPath: z.string().nullable()
})

export type SelectProjectRootFolderRequest = z.infer<typeof selectProjectRootFolderRequestSchema>
export type SelectProjectRootFolderResponse = z.infer<typeof selectProjectRootFolderResponseSchema>

/** OSネイティブのフォルダ選択ダイアログを開くIPC（requirements.md 6.1節）。 */
export const selectProjectRootFolderContract = defineIpcContract({
  channel: PROJECT_SELECT_ROOT_FOLDER_CHANNEL,
  requestSchema: selectProjectRootFolderRequestSchema,
  responseSchema: selectProjectRootFolderResponseSchema
})

export const listProjectsRequestSchema = z.object({})

// requirements.md 6.2節の拡張メタデータ（研究フェーズ・作業中TASK等）は
// docs/tasks.md T-PROJ-060（本バッチ範囲外）で扱うため、ここでは基本情報のみ。
export const projectListItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  rootPath: z.string(),
  description: z.string(),
  updatedAt: z.string()
})

export const listProjectsResponseSchema = z.object({
  projects: z.array(projectListItemSchema)
})

export type ListProjectsRequest = z.infer<typeof listProjectsRequestSchema>
export type ProjectListItem = z.infer<typeof projectListItemSchema>
export type ListProjectsResponse = z.infer<typeof listProjectsResponseSchema>

/** プロジェクト一覧（基本情報）取得IPC（requirements.md 6.2節）。 */
export const listProjectsContract = defineIpcContract({
  channel: PROJECT_LIST_CHANNEL,
  requestSchema: listProjectsRequestSchema,
  responseSchema: listProjectsResponseSchema
})

export const deleteProjectRequestSchema = z.object({
  id: z.string().min(1)
})

export const deleteProjectResponseSchema = z.object({
  id: z.string()
})

export type DeleteProjectRequest = z.infer<typeof deleteProjectRequestSchema>
export type DeleteProjectResponse = z.infer<typeof deleteProjectResponseSchema>

/**
 * プロジェクト削除IPC。アプリ全体設定DBからの登録解除のみを行い、
 * 研究フォルダ自体（rootPath配下）は削除しない（requirements.md 6.2節）。
 */
export const deleteProjectContract = defineIpcContract({
  channel: PROJECT_DELETE_CHANNEL,
  requestSchema: deleteProjectRequestSchema,
  responseSchema: deleteProjectResponseSchema
})

// 「現在アクティブなプロジェクト」の切替完了を表すイベント（design.md 2.2節）。
// project:switchの応答とproject:switchedのプッシュ通知payloadの両方で共有する。
export const projectSwitchedEventSchema = z.object({
  previousProjectId: z.string().nullable(),
  activeProjectId: z.string()
})

export type ProjectSwitchedEvent = z.infer<typeof projectSwitchedEventSchema>

export const switchProjectRequestSchema = z.object({
  id: z.string().min(1)
})

export type SwitchProjectRequest = z.infer<typeof switchProjectRequestSchema>
export type SwitchProjectResponse = z.infer<typeof projectSwitchedEventSchema>

/**
 * プロジェクト切替IPC（requirements.md 6.3節、design.md 2.2節）。
 * Main側で「現在アクティブなプロジェクト」を単一の真実の情報源として更新し、
 * project:switchedイベントを購読側（Renderer）へ配信する起点となる。
 */
export const switchProjectContract = defineIpcContract({
  channel: PROJECT_SWITCH_CHANNEL,
  requestSchema: switchProjectRequestSchema,
  responseSchema: projectSwitchedEventSchema
})

// `.researchflow/config.json`の内容（TASK-012の`ProjectConfig`と同じ形状）。
// rootPath配下の設定ファイルを直接読み書きするため、appDb上のidではなくrootPathをキーにする。
export const projectConfigSchema = z.object({
  name: z.string(),
  description: z.string(),
  color: z.string(),
  defaultAgent: z.string(),
  useBuiltInHistory: z.boolean(),
  protectedPaths: z.array(z.string()),
  // requirements.md 26.1節。検索・AI・履歴等の除外パス（保護パスとは別概念、TASK-070）。
  excludedPaths: z.array(z.string()),
  primaryManagementFilePaths: z.array(z.string())
})

export type ProjectConfigPayload = z.infer<typeof projectConfigSchema>

export const getProjectConfigRequestSchema = z.object({
  rootPath: z.string().min(1)
})

export type GetProjectConfigRequest = z.infer<typeof getProjectConfigRequestSchema>
export type GetProjectConfigResponse = ProjectConfigPayload

/** プロジェクト設定（config.json）取得IPC（requirements.md 18.2節, 25.2節）。 */
export const getProjectConfigContract = defineIpcContract({
  channel: PROJECT_GET_CONFIG_CHANNEL,
  requestSchema: getProjectConfigRequestSchema,
  responseSchema: projectConfigSchema
})

export const updateProtectedPathsRequestSchema = z.object({
  rootPath: z.string().min(1),
  protectedPaths: z.array(z.string())
})

export type UpdateProtectedPathsRequest = z.infer<typeof updateProtectedPathsRequestSchema>
export type UpdateProtectedPathsResponse = ProjectConfigPayload

/**
 * 保護パス更新IPC（requirements.md 18.2節, 25.2節、design.md 6.3節）。
 * config.jsonの他フィールドは変更せず、protectedPathsのみを置き換えて保存する。
 */
export const updateProtectedPathsContract = defineIpcContract({
  channel: PROJECT_UPDATE_PROTECTED_PATHS_CHANNEL,
  requestSchema: updateProtectedPathsRequestSchema,
  responseSchema: projectConfigSchema
})

export const updateExcludedPathsRequestSchema = z.object({
  rootPath: z.string().min(1),
  excludedPaths: z.array(z.string())
})

export type UpdateExcludedPathsRequest = z.infer<typeof updateExcludedPathsRequestSchema>
export type UpdateExcludedPathsResponse = ProjectConfigPayload

/**
 * 除外パス更新IPC（requirements.md 26.1節、TASK-070）。
 * config.jsonの他フィールドは変更せず、excludedPathsのみを置き換えて保存する。
 */
export const updateExcludedPathsContract = defineIpcContract({
  channel: PROJECT_UPDATE_EXCLUDED_PATHS_CHANNEL,
  requestSchema: updateExcludedPathsRequestSchema,
  responseSchema: projectConfigSchema
})

export const initProjectFromTemplateRequestSchema = z.object({
  rootPath: z.string().min(1),
  templateId: z.string().min(1)
})

export const initProjectFromTemplateResponseSchema = z.object({
  createdRelativePaths: z.array(z.string())
})

export type InitProjectFromTemplateRequest = z.infer<typeof initProjectFromTemplateRequestSchema>
export type InitProjectFromTemplateResponse = z.infer<typeof initProjectFromTemplateResponseSchema>

/**
 * 初期化テンプレート適用IPC（requirements.md 7.3節）。Renderer側でプレビューを
 * 承認した後にのみ呼び出す想定で、呼び出された時点でファイル生成が実行される。
 */
export const initProjectFromTemplateContract = defineIpcContract({
  channel: PROJECT_INIT_FROM_TEMPLATE_CHANNEL,
  requestSchema: initProjectFromTemplateRequestSchema,
  responseSchema: initProjectFromTemplateResponseSchema
})
