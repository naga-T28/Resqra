import { BrowserWindow } from 'electron'
import {
  checkContextPathContract,
  applyApprovedPatchesContract,
  previewPatchDiffContract,
  startAgentSessionContract,
  sendAgentMessageContract,
  cancelAgentSessionContract
} from '../../shared/ipc-contract/channels/agent'
import { AGENT_OUTPUT_EVENT_CHANNEL } from '../../shared/ipc-contract/channels/agent.channel'
import { isPathOutsideProjectRoot } from '../agent/context-builder'
import { applyApprovedPatches } from '../agent/patch-apply'
import { createClaudeCodeCliAdapter } from '../agent/claude-code-cli-adapter'
import type { AgentAdapter } from '../agent/adapter'
import { openHistoryDb } from '../db/history-db'
import { readFileContent } from '../fs/file-content'
import { computeDiff, type DiffResult } from '../history/diff-engine'
import { registerIpcHandler } from './registry'
import { IpcHandlerError } from './errors'

async function buildPatchDiff(
  rootPath: string,
  patch: { relativePath: string; newContent: string }
): Promise<{ relativePath: string; diff: DiffResult }> {
  const readResult = await readFileContent(rootPath, patch.relativePath)
  const beforeContent = readResult.ok ? readResult.content : ''
  const diff = await computeDiff({ content: beforeContent }, { content: patch.newContent })
  return { relativePath: patch.relativePath, diff }
}

function mapApplyApprovedPatchesFailureCode(
  reason:
    | 'PERMISSION_DENIED'
    | 'PROTECTED_PATH'
    | 'OUTSIDE_ROOT'
    | 'NO_PATCHES'
    | 'CHECKPOINT_FAILED'
    | 'RESTORE_LOCKED'
): 'INVALID_PAYLOAD' | 'PROTECTED_PATH' | 'OUTSIDE_PROJECT' | 'INTERNAL_ERROR' {
  if (reason === 'PROTECTED_PATH') return 'PROTECTED_PATH'
  if (reason === 'OUTSIDE_ROOT') return 'OUTSIDE_PROJECT'
  if (reason === 'CHECKPOINT_FAILED') return 'INTERNAL_ERROR'
  return 'INVALID_PAYLOAD'
}

/**
 * requirements.md 6.4節・13.3節・13.5節のコンテキストファイル確認・差分承認IPC（TASK-045, 056）に
 * 加え、requirements.md 5.4節のエージェントセッションIPC（TASK-065）を登録する。`adapter`は
 * 既定で`ClaudeCodeCliAdapter`を使うが、テストからは`createMockAgentAdapter()`等を注入できる。
 */
export function registerAgentIpcHandlers(
  adapter: AgentAdapter = createClaudeCodeCliAdapter()
): void {
  const activeSessionUnsubscribers = new Map<string, () => void>()

  registerIpcHandler(checkContextPathContract, async (input) => {
    const isOutsideRoot = await isPathOutsideProjectRoot(input.rootPath, input.candidatePath)
    return { isOutsideRoot }
  })

  registerIpcHandler(applyApprovedPatchesContract, async (input) => {
    const db = openHistoryDb(input.rootPath)
    try {
      const result = await applyApprovedPatches(db, input.mode, {
        rootPath: input.rootPath,
        projectId: input.projectId,
        taskId: input.taskId,
        patches: input.patches
      })
      if (!result.ok) {
        throw new IpcHandlerError(
          mapApplyApprovedPatchesFailureCode(result.reason),
          `agent:apply-approved-patches failed: ${result.reason}`
        )
      }
      return {
        beforeCheckpointId: result.beforeCheckpointId,
        afterCheckpointId: result.afterCheckpointId
      }
    } finally {
      db.close()
    }
  })

  registerIpcHandler(previewPatchDiffContract, async (input) => {
    const files = await Promise.all(
      input.patches.map((patch) => buildPatchDiff(input.rootPath, patch))
    )
    return { files }
  })

  registerIpcHandler(startAgentSessionContract, async (input) => {
    const handle = await adapter.start({
      projectId: input.projectId,
      workingDirectory: input.rootPath,
      prompt: input.prompt,
      contextFiles: input.contextFiles
    })
    const unsubscribe = adapter.onOutput(handle, (event) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.send(AGENT_OUTPUT_EVENT_CHANNEL, { handleId: handle.id, event })
      }
    })
    activeSessionUnsubscribers.set(handle.id, unsubscribe)
    return { handleId: handle.id }
  })

  registerIpcHandler(sendAgentMessageContract, async (input) => {
    if (!activeSessionUnsubscribers.has(input.handleId)) {
      throw new IpcHandlerError(
        'INVALID_PAYLOAD',
        `agent:send-message failed: unknown handleId ${input.handleId}`
      )
    }
    await adapter.sendMessage({ id: input.handleId }, input.message)
    return {}
  })

  registerIpcHandler(cancelAgentSessionContract, async (input) => {
    const unsubscribe = activeSessionUnsubscribers.get(input.handleId)
    if (!unsubscribe) {
      throw new IpcHandlerError(
        'INVALID_PAYLOAD',
        `agent:cancel-session failed: unknown handleId ${input.handleId}`
      )
    }
    await adapter.cancel({ id: input.handleId })
    unsubscribe()
    activeSessionUnsubscribers.delete(input.handleId)
    return {}
  })
}
