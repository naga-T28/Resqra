import { z } from 'zod'
import { defineIpcContract } from '../contract'
import {
  TASK_LIST_CHANNEL,
  TASK_SUGGEST_ID_CHANNEL,
  TASK_CREATE_CHANNEL,
  TASK_GET_START_CONTEXT_CHANNEL,
  TASK_START_CHANNEL,
  TASK_COMPLETE_CHANNEL,
  TASK_GET_DASHBOARD_SUMMARY_CHANNEL,
  TASK_GET_MONTHLY_SUMMARY_CHANNEL
} from './task.channel'

export const taskIndexEntrySchema = z.object({
  taskId: z.string(),
  filePath: z.string(),
  title: z.string(),
  status: z.string(),
  priority: z.string().nullable(),
  phase: z.string().nullable(),
  dueDate: z.string().nullable(),
  updatedAt: z.string()
})

export type TaskIndexEntryPayload = z.infer<typeof taskIndexEntrySchema>

export const listTasksRequestSchema = z.object({
  rootPath: z.string().min(1)
})

export const listTasksResponseSchema = z.object({
  tasks: z.array(taskIndexEntrySchema)
})

export type ListTasksRequest = z.infer<typeof listTasksRequestSchema>
export type ListTasksResponse = z.infer<typeof listTasksResponseSchema>

/**
 * TASK一覧取得IPC（requirements.md 10.3節）。呼び出しごとに`tasks/`配下を再走査して
 * `task_index`を再構築してから返す（TASK-031の手動トリガー方式）。
 */
export const listTasksContract = defineIpcContract({
  channel: TASK_LIST_CHANNEL,
  requestSchema: listTasksRequestSchema,
  responseSchema: listTasksResponseSchema
})

export const suggestTaskIdRequestSchema = z.object({
  rootPath: z.string().min(1)
})

export const suggestTaskIdResponseSchema = z.object({
  suggestedId: z.string()
})

export type SuggestTaskIdRequest = z.infer<typeof suggestTaskIdRequestSchema>
export type SuggestTaskIdResponse = z.infer<typeof suggestTaskIdResponseSchema>

/** requirements.md 10.4節の連番ID自動提案IPC。 */
export const suggestTaskIdContract = defineIpcContract({
  channel: TASK_SUGGEST_ID_CHANNEL,
  requestSchema: suggestTaskIdRequestSchema,
  responseSchema: suggestTaskIdResponseSchema
})

export const createTaskRequestSchema = z.object({
  rootPath: z.string().min(1),
  id: z.string().min(1),
  title: z.string().min(1),
  slug: z.string().min(1)
})

export const createTaskResponseSchema = z.object({
  relativePath: z.string()
})

export type CreateTaskRequest = z.infer<typeof createTaskRequestSchema>
export type CreateTaskResponse = z.infer<typeof createTaskResponseSchema>

/** requirements.md 10.4節のTASK作成IPC。 */
export const createTaskContract = defineIpcContract({
  channel: TASK_CREATE_CHANNEL,
  requestSchema: createTaskRequestSchema,
  responseSchema: createTaskResponseSchema
})

export const getTaskStartContextRequestSchema = z.object({
  rootPath: z.string().min(1),
  taskId: z.string().min(1)
})

export const getTaskStartContextResponseSchema = z.object({
  agentsMd: z.string(),
  progressMd: z.string(),
  roadmapMd: z.string(),
  decisionsMd: z.string(),
  taskContent: z.string(),
  taskRelativePath: z.string(),
  contextFileCandidates: z.array(z.string())
})

export type GetTaskStartContextRequest = z.infer<typeof getTaskStartContextRequestSchema>
export type GetTaskStartContextResponse = z.infer<typeof getTaskStartContextResponseSchema>

/** requirements.md 10.5節・AC-003のTASK開始時の文脈確認IPC。 */
export const getTaskStartContextContract = defineIpcContract({
  channel: TASK_GET_START_CONTEXT_CHANNEL,
  requestSchema: getTaskStartContextRequestSchema,
  responseSchema: getTaskStartContextResponseSchema
})

export const startTaskRequestSchema = z.object({
  rootPath: z.string().min(1),
  taskId: z.string().min(1)
})

export const startTaskResponseSchema = z.object({})

export type StartTaskRequest = z.infer<typeof startTaskRequestSchema>
export type StartTaskResponse = z.infer<typeof startTaskResponseSchema>

/** requirements.md 10.5節手順8: TASK状態をin_progressへ変更するIPC。 */
export const startTaskContract = defineIpcContract({
  channel: TASK_START_CHANNEL,
  requestSchema: startTaskRequestSchema,
  responseSchema: startTaskResponseSchema
})

export const completeTaskRequestSchema = z.object({
  rootPath: z.string().min(1),
  taskId: z.string().min(1)
})

export const completeTaskResponseSchema = z.object({})

export type CompleteTaskRequest = z.infer<typeof completeTaskRequestSchema>
export type CompleteTaskResponse = z.infer<typeof completeTaskResponseSchema>

/** requirements.md 10.6節のTASK完了フローで、TASK状態をdoneへ変更するIPC。 */
export const completeTaskContract = defineIpcContract({
  channel: TASK_COMPLETE_CHANNEL,
  requestSchema: completeTaskRequestSchema,
  responseSchema: completeTaskResponseSchema
})

export const getDashboardSummaryRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1)
})

export const dashboardSummarySchema = z.object({
  currentPhase: z.string().nullable(),
  currentTaskIds: z.array(z.string()),
  taskCounts: z.object({
    done: z.number(),
    inProgress: z.number(),
    backlog: z.number()
  }),
  unresolvedIssues: z.string().nullable(),
  nextTasks: z.string().nullable(),
  recentDecisions: z.array(z.string()),
  lastResearchAt: z.string().nullable()
})

export const getDashboardSummaryResponseSchema = dashboardSummarySchema

export type GetDashboardSummaryRequest = z.infer<typeof getDashboardSummaryRequestSchema>
export type GetDashboardSummaryResponse = z.infer<typeof getDashboardSummaryResponseSchema>

/** requirements.md 9.1〜9.3節のダッシュボード集計結果取得IPC（TASK-053）。 */
export const getDashboardSummaryContract = defineIpcContract({
  channel: TASK_GET_DASHBOARD_SUMMARY_CHANNEL,
  requestSchema: getDashboardSummaryRequestSchema,
  responseSchema: getDashboardSummaryResponseSchema
})

export const getMonthlySummaryRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1),
  year: z.number().int(),
  month: z.number().int().min(1).max(12)
})

export const dailySummaryEntrySchema = z.object({
  date: z.string(),
  completedTaskCount: z.number(),
  checkpointCount: z.number(),
  hasDueTask: z.boolean(),
  changedFileNames: z.array(z.string()),
  updatedTaskTitles: z.array(z.string())
})

export const getMonthlySummaryResponseSchema = z.object({
  year: z.number(),
  month: z.number(),
  days: z.array(dailySummaryEntrySchema)
})

export type GetMonthlySummaryRequest = z.infer<typeof getMonthlySummaryRequestSchema>
export type GetMonthlySummaryResponse = z.infer<typeof getMonthlySummaryResponseSchema>

/**
 * requirements.md 11.1節・11.4節の月間カレンダー集計結果取得IPC（TASK-052、TASK-055で
 * `changedFileNames`/`updatedTaskTitles`を追加）。
 */
export const getMonthlySummaryContract = defineIpcContract({
  channel: TASK_GET_MONTHLY_SUMMARY_CHANNEL,
  requestSchema: getMonthlySummaryRequestSchema,
  responseSchema: getMonthlySummaryResponseSchema
})
