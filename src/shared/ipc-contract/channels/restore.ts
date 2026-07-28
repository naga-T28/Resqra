import { z } from 'zod'
import { defineIpcContract } from '../contract'
import { RESTORE_PREVIEW_CHANNEL, RESTORE_APPLY_SINGLE_FILE_CHANNEL } from './restore.channel'
import { diffResultSchema } from './agent'

export const restorePreviewRequestSchema = z.object({
  rootPath: z.string().min(1),
  checkpointId: z.string().min(1),
  filePath: z.string().min(1)
})

export const restorePreviewResponseSchema = z.object({
  diff: diffResultSchema
})

export type RestorePreviewRequest = z.infer<typeof restorePreviewRequestSchema>
export type RestorePreviewResponse = z.infer<typeof restorePreviewResponseSchema>

/**
 * requirements.md 15.6節・AC-009の単一ファイル復元プレビューIPC（TASK-062）。
 * 現在のファイル内容（before）とチェックポイント時点の内容（after=復元後の状態）の
 * 差分を返す。TASK-036の`computeDiff`と同じ`DiffResult`形状（agent.tsの
 * `diffResultSchema`を再利用）で表現する。
 */
export const restorePreviewContract = defineIpcContract({
  channel: RESTORE_PREVIEW_CHANNEL,
  requestSchema: restorePreviewRequestSchema,
  responseSchema: restorePreviewResponseSchema
})

export const restoreApplySingleFileRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1),
  checkpointId: z.string().min(1),
  filePath: z.string().min(1)
})

export const restoreApplySingleFileResponseSchema = z.object({
  beforeRestoreCheckpointId: z.string(),
  journalStatus: z.enum(['completed', 'failed']),
  applied: z.boolean()
})

export type RestoreApplySingleFileRequest = z.infer<typeof restoreApplySingleFileRequestSchema>
export type RestoreApplySingleFileResponse = z.infer<typeof restoreApplySingleFileResponseSchema>

/**
 * requirements.md 15.6節・AC-009の単一ファイル復元実行IPC（TASK-062）。
 * (1) `before_restore`退避チェックポイント作成、(2) journal作成→`ready`遷移、
 * (3) TASK-061の排他ロックを内包する`applyRestore`（TASK-060）呼び出し、の順に処理する。
 */
export const restoreApplySingleFileContract = defineIpcContract({
  channel: RESTORE_APPLY_SINGLE_FILE_CHANNEL,
  requestSchema: restoreApplySingleFileRequestSchema,
  responseSchema: restoreApplySingleFileResponseSchema
})
