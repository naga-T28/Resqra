import { z } from 'zod'
import { defineIpcContract } from '../contract'
import {
  RESTORE_PREVIEW_CHANNEL,
  RESTORE_APPLY_SINGLE_FILE_CHANNEL,
  RESTORE_LIST_INCOMPLETE_CHANNEL,
  RESTORE_ROLLBACK_INCOMPLETE_CHANNEL,
  RESTORE_RETRY_INCOMPLETE_CHANNEL
} from './restore.channel'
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
  filePath: z.string().min(1),
  /**
   * 保護パス（`protectedPaths`）に一致するファイルの復元を、追加確認済みとして
   * 実行する場合に`true`を渡す。省略時（`false`扱い）は保護パスへの復元が
   * `PROTECTED_PATH`エラーで拒否される（2026-07-28コードレビューFIX-007対応）。
   */
  confirmProtectedPath: z.boolean().optional()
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
 * (1) 保護パス確認・対象ファイル存在確認、(2) 復元排他ロックの取得、(3) ロック保持中に
 * `before_restore`退避チェックポイント作成、(4) journal作成→`ready`遷移・永続化、
 * (5) `applyRestoreWhileLocked`（TASK-060）呼び出し、(6) ロック解放、の順に処理する
 * （2026-07-28コードレビューFIX-004対応。以前は退避チェックポイント作成後に
 * `applyRestore`内部でロックを取得しており、退避作成から適用開始までの間に競合が
 * 起こり得た）。
 */
export const restoreApplySingleFileContract = defineIpcContract({
  channel: RESTORE_APPLY_SINGLE_FILE_CHANNEL,
  requestSchema: restoreApplySingleFileRequestSchema,
  responseSchema: restoreApplySingleFileResponseSchema
})

export const restoreListIncompleteRequestSchema = z.object({
  rootPath: z.string().min(1)
})

const incompleteRestoreOperationSchema = z.object({
  operationId: z.string(),
  status: z.enum(['preparing', 'ready', 'applying', 'rolling_back']),
  targetRelativePaths: z.array(z.string()),
  integrityStatus: z.enum(['valid', 'missing_objects', 'hash_mismatch', 'unknown'])
})

export const restoreListIncompleteResponseSchema = z.object({
  operations: z.array(incompleteRestoreOperationSchema)
})

export type RestoreListIncompleteRequest = z.infer<typeof restoreListIncompleteRequestSchema>
export type RestoreListIncompleteResponse = z.infer<typeof restoreListIncompleteResponseSchema>
export type IncompleteRestoreOperationPayload = z.infer<typeof incompleteRestoreOperationSchema>

/**
 * requirements.md 15.6節・design.md 7.7節の起動時未完了ジャーナル検出IPC（TASK-063）。
 * `preparing`/`ready`/`applying`/`rolling_back`状態のjournalを一覧で返す。
 */
export const restoreListIncompleteContract = defineIpcContract({
  channel: RESTORE_LIST_INCOMPLETE_CHANNEL,
  requestSchema: restoreListIncompleteRequestSchema,
  responseSchema: restoreListIncompleteResponseSchema
})

export const restoreRollbackIncompleteRequestSchema = z.object({
  rootPath: z.string().min(1),
  operationId: z.string().min(1)
})

export const restoreRollbackIncompleteResponseSchema = z.object({
  operationId: z.string(),
  status: z.enum(['preparing', 'ready', 'applying', 'rolling_back', 'rolled_back'])
})

export type RestoreRollbackIncompleteRequest = z.infer<
  typeof restoreRollbackIncompleteRequestSchema
>
export type RestoreRollbackIncompleteResponse = z.infer<
  typeof restoreRollbackIncompleteResponseSchema
>

/** design.md 7.7節の「操作前状態へロールバック」実行IPC（TASK-063、既定選択肢）。 */
export const restoreRollbackIncompleteContract = defineIpcContract({
  channel: RESTORE_ROLLBACK_INCOMPLETE_CHANNEL,
  requestSchema: restoreRollbackIncompleteRequestSchema,
  responseSchema: restoreRollbackIncompleteResponseSchema
})

export const restoreRetryIncompleteRequestSchema = z.object({
  rootPath: z.string().min(1),
  operationId: z.string().min(1)
})

export const restoreRetryIncompleteResponseSchema = z.object({
  operationId: z.string(),
  status: z.enum(['completed', 'failed'])
})

export type RestoreRetryIncompleteRequest = z.infer<typeof restoreRetryIncompleteRequestSchema>
export type RestoreRetryIncompleteResponse = z.infer<typeof restoreRetryIncompleteResponseSchema>

/**
 * design.md 7.7節の「再試行」実行IPC（TASK-063）。復元元チェックポイントのmanifest
 * 整合性が`valid`の場合のみ許可される（受け入れ基準3）。
 */
export const restoreRetryIncompleteContract = defineIpcContract({
  channel: RESTORE_RETRY_INCOMPLETE_CHANNEL,
  requestSchema: restoreRetryIncompleteRequestSchema,
  responseSchema: restoreRetryIncompleteResponseSchema
})
