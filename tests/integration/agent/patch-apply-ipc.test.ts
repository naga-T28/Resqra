import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { registerAgentIpcHandlers } from '../../../src/main/ipc/agent'
import { AGENT_APPLY_APPROVED_PATCHES_CHANNEL } from '../../../src/shared/ipc-contract/channels/agent.channel'
import type { IpcResult } from '../../../src/shared/types/ipc-result'
import type { ApplyApprovedPatchesResponse } from '../../../src/shared/ipc-contract/channels/agent'

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn()
  }
}))

const fakeEvent = {} as IpcMainInvokeEvent

type ApplyApprovedPatchesHandlerFn = (
  event: IpcMainInvokeEvent,
  rawInput: unknown
) => Promise<IpcResult<ApplyApprovedPatchesResponse>>

function getApplyApprovedPatchesHandler(): ApplyApprovedPatchesHandlerFn {
  const handleMock = vi.mocked(ipcMain.handle)
  const call = handleMock.mock.calls.find(
    ([channel]) => channel === AGENT_APPLY_APPROVED_PATCHES_CHANNEL
  )
  if (!call) {
    throw new Error(`No handler registered for channel: ${AGENT_APPLY_APPROVED_PATCHES_CHANNEL}`)
  }
  return call[1] as ApplyApprovedPatchesHandlerFn
}

describe('agent:apply-approved-patches（IPC経由の統合テスト、TASK-056）', () => {
  let projectRootPath: string

  beforeEach(async () => {
    vi.mocked(ipcMain.handle).mockClear()
    projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-patch-apply-ipc-test-'))
    registerAgentIpcHandlers()
  })

  afterEach(async () => {
    await rm(projectRootPath, { recursive: true, force: true })
  })

  it('正常系: ask-before-editモードで承認すると実ファイルへ反映される', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), '# 元の内容', 'utf-8')
    const handle = getApplyApprovedPatchesHandler()

    const result = await handle(fakeEvent, {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: null,
      mode: 'ask-before-edit',
      patches: [{ relativePath: 'note.md', newContent: '# AIによる変更後の内容' }]
    })

    expect(result.ok).toBe(true)
    const content = await readFile(path.join(projectRootPath, 'note.md'), 'utf-8')
    expect(content).toBe('# AIによる変更後の内容')
  })

  it('異常系: read-onlyモードでは反映されずエラーが返る', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), '# 元の内容', 'utf-8')
    const handle = getApplyApprovedPatchesHandler()

    const result = await handle(fakeEvent, {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: null,
      mode: 'read-only',
      patches: [{ relativePath: 'note.md', newContent: '# 変更されないはず' }]
    })

    expect(result.ok).toBe(false)
    const content = await readFile(path.join(projectRootPath, 'note.md'), 'utf-8')
    expect(content).toBe('# 元の内容')
  })

  it('異常系: 保護パス（.env）への変更提案はPROTECTED_PATHで拒否され反映されない', async () => {
    await writeFile(path.join(projectRootPath, '.env'), 'SECRET=1', 'utf-8')
    const handle = getApplyApprovedPatchesHandler()

    const result = await handle(fakeEvent, {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: null,
      mode: 'ask-before-edit',
      patches: [{ relativePath: '.env', newContent: 'SECRET=leaked' }]
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('PROTECTED_PATH')
    }
    const content = await readFile(path.join(projectRootPath, '.env'), 'utf-8')
    expect(content).toBe('SECRET=1')
  })
})
