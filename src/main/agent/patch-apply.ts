import type { HistoryDb } from '../db/history-db'
import type { AgentPermissionMode } from './adapter'
import { canApplyFileEdits } from './permission'
import { resolveRealPathWithinRoot } from '../security/path-guard'
import { createPathMatcher, DEFAULT_PROTECTED_PATH_PATTERNS } from '../security/path-rules'
import { atomicWriteFile } from '../fs/atomic-write'
import { createCheckpoint } from '../history/create-checkpoint'
import { isRestoreLocked } from '../history/restore-lock'

export interface FilePatch {
  readonly relativePath: string
  readonly newContent: string
}

export interface ApplyApprovedPatchesInput {
  readonly rootPath: string
  readonly projectId: string
  readonly taskId: string | null
  readonly patches: readonly FilePatch[]
  readonly protectedPathPatterns?: readonly string[]
}

export interface ApplyApprovedPatchesSuccess {
  readonly ok: true
  readonly beforeCheckpointId: string
  readonly afterCheckpointId: string
}

export interface ApplyApprovedPatchesFailure {
  readonly ok: false
  readonly reason:
    | 'PERMISSION_DENIED'
    | 'PROTECTED_PATH'
    | 'OUTSIDE_ROOT'
    | 'NO_PATCHES'
    | 'CHECKPOINT_FAILED'
    | 'RESTORE_LOCKED'
  readonly relativePath?: string
}

export type ApplyApprovedPatchesResult = ApplyApprovedPatchesSuccess | ApplyApprovedPatchesFailure

/**
 * requirements.md 13.4節のAsk Before Editモード適用ロジック（TASK-046）。ユーザー承認済みの
 * 構造化パッチ（ファイル単位の新内容。Unified diffからの解決は呼び出し側の責務とし、
 * 本関数は解決済みの新内容を受け取る）を、パス・保護パスの再検証を経て原子的に反映する。
 * 適用前後にそれぞれ`before_ai_edit`/`after_ai_edit`チェックポイントを自動作成する
 * （TASK-039の`createCheckpoint`をそのまま利用）。
 */
export async function applyApprovedPatches(
  db: HistoryDb,
  mode: AgentPermissionMode,
  input: ApplyApprovedPatchesInput
): Promise<ApplyApprovedPatchesResult> {
  if (await isRestoreLocked(input.rootPath)) {
    return { ok: false, reason: 'RESTORE_LOCKED' }
  }
  if (!canApplyFileEdits(mode)) {
    return { ok: false, reason: 'PERMISSION_DENIED' }
  }
  if (input.patches.length === 0) {
    return { ok: false, reason: 'NO_PATCHES' }
  }

  const protectedMatcher = createPathMatcher(
    input.protectedPathPatterns ?? DEFAULT_PROTECTED_PATH_PATTERNS
  )

  for (const patch of input.patches) {
    const resolved = await resolveRealPathWithinRoot(input.rootPath, patch.relativePath)
    if (!resolved.ok) {
      return { ok: false, reason: 'OUTSIDE_ROOT', relativePath: patch.relativePath }
    }
    if (protectedMatcher.matches(patch.relativePath)) {
      return { ok: false, reason: 'PROTECTED_PATH', relativePath: patch.relativePath }
    }
  }

  const changedRelativePaths = input.patches.map((patch) => patch.relativePath)

  const beforeResult = await createCheckpoint(input.rootPath, db, {
    projectId: input.projectId,
    title: 'AI編集適用前',
    description: '',
    type: 'before_ai_edit',
    taskId: input.taskId,
    researchSessionId: null,
    createdBy: 'agent',
    changedRelativePaths
  })
  if (!beforeResult.ok) {
    return { ok: false, reason: 'CHECKPOINT_FAILED' }
  }

  for (const patch of input.patches) {
    const resolved = await resolveRealPathWithinRoot(input.rootPath, patch.relativePath)
    if (resolved.ok) {
      await atomicWriteFile(resolved.absolutePath, patch.newContent)
    }
  }

  const afterResult = await createCheckpoint(input.rootPath, db, {
    projectId: input.projectId,
    title: 'AI編集適用後',
    description: '',
    type: 'after_ai_edit',
    taskId: input.taskId,
    researchSessionId: null,
    createdBy: 'agent',
    changedRelativePaths
  })
  if (!afterResult.ok) {
    return { ok: false, reason: 'CHECKPOINT_FAILED' }
  }

  return {
    ok: true,
    beforeCheckpointId: beforeResult.checkpointId,
    afterCheckpointId: afterResult.checkpointId
  }
}
