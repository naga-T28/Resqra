import { z } from 'zod'
import { defineIpcContract } from '../contract'
import {
  AGENT_CHECK_CONTEXT_PATH_CHANNEL,
  AGENT_APPLY_APPROVED_PATCHES_CHANNEL,
  AGENT_PREVIEW_PATCH_DIFF_CHANNEL,
  AGENT_START_SESSION_CHANNEL,
  AGENT_SEND_MESSAGE_CHANNEL,
  AGENT_CANCEL_SESSION_CHANNEL
} from './agent.channel'

export const checkContextPathRequestSchema = z.object({
  rootPath: z.string().min(1),
  candidatePath: z.string().min(1)
})

export const checkContextPathResponseSchema = z.object({
  isOutsideRoot: z.boolean()
})

export type CheckContextPathRequest = z.infer<typeof checkContextPathRequestSchema>
export type CheckContextPathResponse = z.infer<typeof checkContextPathResponseSchema>

/** requirements.md 6.4節・13.3節の、コンテキストファイル追加時のプロジェクト外判定IPC（TASK-045）。 */
export const checkContextPathContract = defineIpcContract({
  channel: AGENT_CHECK_CONTEXT_PATH_CHANNEL,
  requestSchema: checkContextPathRequestSchema,
  responseSchema: checkContextPathResponseSchema
})

// requirements.md 13.4節の4段階の権限モード（src/main/agent/adapter.tsの`AgentPermissionMode`）。
export const agentPermissionModeSchema = z.union([
  z.literal('read-only'),
  z.literal('ask-before-edit'),
  z.literal('workspace-edit'),
  z.literal('command-execution')
])

export const filePatchSchema = z.object({
  relativePath: z.string().min(1),
  newContent: z.string()
})

export const applyApprovedPatchesRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1),
  taskId: z.string().nullable(),
  mode: agentPermissionModeSchema,
  patches: z.array(filePatchSchema)
})

export const applyApprovedPatchesResponseSchema = z.object({
  beforeCheckpointId: z.string(),
  afterCheckpointId: z.string()
})

export type ApplyApprovedPatchesRequest = z.infer<typeof applyApprovedPatchesRequestSchema>
export type ApplyApprovedPatchesResponse = z.infer<typeof applyApprovedPatchesResponseSchema>

/**
 * requirements.md 13.5節・AC-004のAI差分承認IPC（TASK-056）。承認済みパッチをMain側で
 * 再検証（パス・保護パス・権限モード）してから原子的に適用する（TASK-046の
 * `applyApprovedPatches`をそのまま利用）。
 */
export const applyApprovedPatchesContract = defineIpcContract({
  channel: AGENT_APPLY_APPROVED_PATCHES_CHANNEL,
  requestSchema: applyApprovedPatchesRequestSchema,
  responseSchema: applyApprovedPatchesResponseSchema
})

// TASK-036の`DiffResult`（src/main/history/diff-engine.ts）と対応するIPC向けスキーマ。
const textDiffLineSchema = z.object({
  type: z.union([z.literal('added'), z.literal('removed'), z.literal('unchanged')]),
  beforeLineNumber: z.number().nullable(),
  afterLineNumber: z.number().nullable(),
  content: z.string()
})

const binaryFileMetadataSchema = z.object({
  size: z.number(),
  contentHash: z.string(),
  updatedAt: z.string().nullable()
})

export const diffResultSchema = z.union([
  z.object({ kind: z.literal('text'), lines: z.array(textDiffLineSchema) }),
  z.object({
    kind: z.literal('binary'),
    before: binaryFileMetadataSchema,
    after: binaryFileMetadataSchema
  })
])

export type DiffResultPayload = z.infer<typeof diffResultSchema>

export const previewPatchDiffRequestSchema = z.object({
  rootPath: z.string().min(1),
  patches: z.array(filePatchSchema)
})

export const previewPatchDiffResponseSchema = z.object({
  files: z.array(
    z.object({
      relativePath: z.string(),
      diff: diffResultSchema
    })
  )
})

export type PreviewPatchDiffRequest = z.infer<typeof previewPatchDiffRequestSchema>
export type PreviewPatchDiffResponse = z.infer<typeof previewPatchDiffResponseSchema>

/**
 * 提案パッチの新内容と現在のファイル内容との差分プレビューIPC（TASK-056）。
 * `applyApprovedPatches`と異なり、実際にはファイルへ書き込まない読み取り専用の操作。
 */
export const previewPatchDiffContract = defineIpcContract({
  channel: AGENT_PREVIEW_PATCH_DIFF_CHANNEL,
  requestSchema: previewPatchDiffRequestSchema,
  responseSchema: previewPatchDiffResponseSchema
})

// src/main/agent/adapter.tsの`AgentOutputEvent`と対応するIPC向けスキーマ（TASK-065）。
export const agentOutputEventSchema = z.union([
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('edit-proposal'), filePath: z.string(), diff: z.string() }),
  z.object({ type: z.literal('done') }),
  z.object({ type: z.literal('error'), message: z.string() })
])

export type AgentOutputEventPayload = z.infer<typeof agentOutputEventSchema>

export const startAgentSessionRequestSchema = z.object({
  rootPath: z.string().min(1),
  projectId: z.string().min(1),
  prompt: z.string(),
  contextFiles: z.array(z.string())
})

export const startAgentSessionResponseSchema = z.object({
  handleId: z.string()
})

export type StartAgentSessionRequest = z.infer<typeof startAgentSessionRequestSchema>
export type StartAgentSessionResponse = z.infer<typeof startAgentSessionResponseSchema>

/**
 * requirements.md 5.4節・13.1〜13.3節のエージェントセッション開始IPC（TASK-065）。
 * TASK-019/021の`AgentAdapter.start()`をそのままIPC化する。
 */
export const startAgentSessionContract = defineIpcContract({
  channel: AGENT_START_SESSION_CHANNEL,
  requestSchema: startAgentSessionRequestSchema,
  responseSchema: startAgentSessionResponseSchema
})

export const sendAgentMessageRequestSchema = z.object({
  handleId: z.string().min(1),
  message: z.string().min(1)
})

export const sendAgentMessageResponseSchema = z.object({})

export type SendAgentMessageRequest = z.infer<typeof sendAgentMessageRequestSchema>
export type SendAgentMessageResponse = z.infer<typeof sendAgentMessageResponseSchema>

/** エージェントへのメッセージ送信IPC（TASK-065）。応答は`agent:output`イベントで逐次配信される。 */
export const sendAgentMessageContract = defineIpcContract({
  channel: AGENT_SEND_MESSAGE_CHANNEL,
  requestSchema: sendAgentMessageRequestSchema,
  responseSchema: sendAgentMessageResponseSchema
})

export const cancelAgentSessionRequestSchema = z.object({
  handleId: z.string().min(1)
})

export const cancelAgentSessionResponseSchema = z.object({})

export type CancelAgentSessionRequest = z.infer<typeof cancelAgentSessionRequestSchema>
export type CancelAgentSessionResponse = z.infer<typeof cancelAgentSessionResponseSchema>

/** エージェントセッションのキャンセルIPC（TASK-065）。 */
export const cancelAgentSessionContract = defineIpcContract({
  channel: AGENT_CANCEL_SESSION_CHANNEL,
  requestSchema: cancelAgentSessionRequestSchema,
  responseSchema: cancelAgentSessionResponseSchema
})

export const agentOutputEventWithHandleSchema = z.object({
  handleId: z.string(),
  event: agentOutputEventSchema
})

export type AgentOutputEventWithHandle = z.infer<typeof agentOutputEventWithHandleSchema>
