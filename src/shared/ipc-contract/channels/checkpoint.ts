import { z } from 'zod'
import { defineIpcContract } from '../contract'
import {
  CHECKPOINT_PREVIEW_CHANGES_CHANNEL,
  CHECKPOINT_CREATE_CHANNEL,
  CHECKPOINT_LIST_CHANNEL,
  CHECKPOINT_GET_DETAIL_CHANNEL,
  CHECKPOINT_READ_FILE_CHANNEL
} from './checkpoint.channel'

const checkpointTypeSchema = z.enum([
  'manual',
  'session_end',
  'task_complete',
  'before_ai_edit',
  'after_ai_edit',
  'before_restore',
  'milestone',
  'auto_recovery'
])

const checkpointCreatedBySchema = z.enum(['user', 'agent', 'system'])

const checkpointFileChangeSchema = z.object({
  relativePath: z.string(),
  changeType: z.enum(['added', 'modified']),
  addedLines: z.number(),
  deletedLines: z.number()
})

export const previewCheckpointChangesRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1),
  changedRelativePaths: z.array(z.string().min(1))
})

export const previewCheckpointChangesResponseSchema = z.object({
  hasChanges: z.boolean(),
  files: z.array(checkpointFileChangeSchema),
  totalAddedLines: z.number(),
  totalDeletedLines: z.number()
})

export type PreviewCheckpointChangesRequest = z.infer<typeof previewCheckpointChangesRequestSchema>
export type PreviewCheckpointChangesResponse = z.infer<
  typeof previewCheckpointChangesResponseSchema
>

/** requirements.md 15.4節の「作成前に対象ファイルと差分を確認できる」IPC。 */
export const previewCheckpointChangesContract = defineIpcContract({
  channel: CHECKPOINT_PREVIEW_CHANGES_CHANNEL,
  requestSchema: previewCheckpointChangesRequestSchema,
  responseSchema: previewCheckpointChangesResponseSchema
})

export const createCheckpointRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  type: checkpointTypeSchema,
  taskId: z.string().nullable(),
  researchSessionId: z.string().nullable(),
  createdBy: checkpointCreatedBySchema,
  changedRelativePaths: z.array(z.string().min(1))
})

export const createCheckpointResponseSchema = z.object({
  checkpointId: z.string(),
  manifestFilePath: z.string()
})

export type CreateCheckpointRequest = z.infer<typeof createCheckpointRequestSchema>
export type CreateCheckpointResponse = z.infer<typeof createCheckpointResponseSchema>

/** requirements.md 15.4節・AC-008のチェックポイント作成IPC。 */
export const createCheckpointContract = defineIpcContract({
  channel: CHECKPOINT_CREATE_CHANNEL,
  requestSchema: createCheckpointRequestSchema,
  responseSchema: createCheckpointResponseSchema
})

const checkpointListEntrySchema = z.object({
  id: z.string(),
  parentCheckpointId: z.string().nullable(),
  type: z.string(),
  title: z.string(),
  description: z.string(),
  taskId: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
  fileCount: z.number(),
  addedLines: z.number(),
  deletedLines: z.number(),
  isMilestone: z.boolean()
})

export const listCheckpointsRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1),
  taskId: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  date: z.string().min(1).optional()
})

export const listCheckpointsResponseSchema = z.object({
  checkpoints: z.array(checkpointListEntrySchema)
})

export type ListCheckpointsRequest = z.infer<typeof listCheckpointsRequestSchema>
export type ListCheckpointsResponse = z.infer<typeof listCheckpointsResponseSchema>
export type CheckpointListEntryPayload = z.infer<typeof checkpointListEntrySchema>

/** requirements.md 15.5節のチェックポイント一覧IPC（TASK-043）。 */
export const listCheckpointsContract = defineIpcContract({
  channel: CHECKPOINT_LIST_CHANNEL,
  requestSchema: listCheckpointsRequestSchema,
  responseSchema: listCheckpointsResponseSchema
})

const checkpointFileEntrySchema = z.object({
  filePath: z.string(),
  contentHash: z.string(),
  changeType: z.string(),
  fileSize: z.number().nullable(),
  mimeType: z.string().nullable()
})

export const getCheckpointDetailRequestSchema = z.object({
  rootPath: z.string().min(1),
  checkpointId: z.string().min(1)
})

export const getCheckpointDetailResponseSchema = checkpointListEntrySchema.extend({
  files: z.array(checkpointFileEntrySchema)
})

export type GetCheckpointDetailRequest = z.infer<typeof getCheckpointDetailRequestSchema>
export type GetCheckpointDetailResponse = z.infer<typeof getCheckpointDetailResponseSchema>

/** requirements.md 15.5節のチェックポイント詳細IPC（TASK-043）。 */
export const getCheckpointDetailContract = defineIpcContract({
  channel: CHECKPOINT_GET_DETAIL_CHANNEL,
  requestSchema: getCheckpointDetailRequestSchema,
  responseSchema: getCheckpointDetailResponseSchema
})

export const readCheckpointFileRequestSchema = z.object({
  rootPath: z.string().min(1),
  checkpointId: z.string().min(1),
  filePath: z.string().min(1)
})

export const readCheckpointFileResponseSchema = z.object({
  content: z.string()
})

export type ReadCheckpointFileRequest = z.infer<typeof readCheckpointFileRequestSchema>
export type ReadCheckpointFileResponse = z.infer<typeof readCheckpointFileResponseSchema>

/** requirements.md 15.5節の「任意時点のファイル内容の読み取り専用閲覧」IPC（TASK-043）。 */
export const readCheckpointFileContract = defineIpcContract({
  channel: CHECKPOINT_READ_FILE_CHANNEL,
  requestSchema: readCheckpointFileRequestSchema,
  responseSchema: readCheckpointFileResponseSchema
})
