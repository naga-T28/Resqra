import { mkdtemp, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { registerRestoreIpcHandlers } from '../../../src/main/ipc/restore'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'
import { createCheckpoint } from '../../../src/main/history/create-checkpoint'
import { acquireRestoreLock, releaseRestoreLock } from '../../../src/main/history/restore-lock'
import { readRestoreJournal } from '../../../src/main/history/restore-journal'
import { createConfigStore, EMPTY_PROJECT_CONFIG } from '../../../src/main/project/config-store'
import {
  RESTORE_PREVIEW_CHANNEL,
  RESTORE_APPLY_SINGLE_FILE_CHANNEL
} from '../../../src/shared/ipc-contract/channels/restore.channel'
import type { IpcResult } from '../../../src/shared/types/ipc-result'
import type {
  RestorePreviewResponse,
  RestoreApplySingleFileResponse
} from '../../../src/shared/ipc-contract/channels/restore'

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn()
  }
}))

const fakeEvent = {} as IpcMainInvokeEvent

type HandlerFn<TResponse> = (
  event: IpcMainInvokeEvent,
  rawInput: unknown
) => Promise<IpcResult<TResponse>>

function getHandler<TResponse>(channel: string): HandlerFn<TResponse> {
  const handleMock = vi.mocked(ipcMain.handle)
  const call = handleMock.mock.calls.find(([registeredChannel]) => registeredChannel === channel)
  if (!call) {
    throw new Error(`No handler registered for channel: ${channel}`)
  }
  return call[1] as HandlerFn<TResponse>
}

async function readOnlyOperationJournal(rootPath: string) {
  const operationsDirPath = path.join(rootPath, '.researchflow', 'history', 'operations')
  const [operationId] = await readdir(operationsDirPath)
  return readRestoreJournal(rootPath, operationId)
}

async function createSourceCheckpoint(rootPath: string, db: HistoryDb): Promise<string> {
  await writeFile(path.join(rootPath, 'note.md'), '元の内容', 'utf-8')
  const result = await createCheckpoint(rootPath, db, {
    projectId: 'project-001',
    title: '復元対象チェックポイント',
    description: '',
    type: 'manual',
    taskId: null,
    researchSessionId: null,
    createdBy: 'user',
    changedRelativePaths: ['note.md']
  })
  if (!result.ok) {
    throw new Error(`setup failed: ${result.reason}`)
  }
  return result.checkpointId
}

describe('単一ファイル復元IPC（TASK-062）', () => {
  let rootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    vi.mocked(ipcMain.handle).mockClear()
    rootPath = await mkdtemp(path.join(tmpdir(), 'resqra-restore-ipc-test-'))
    db = openHistoryDb(rootPath)
    registerRestoreIpcHandlers()
  })

  afterEach(async () => {
    db.close()
    await rm(rootPath, { recursive: true, force: true })
  })

  it('正常系: プレビュー取得→復元実行→ファイル内容の置換→before_restoreチェックポイント作成→journal completedまでの一連', async () => {
    const checkpointId = await createSourceCheckpoint(rootPath, db)
    await writeFile(path.join(rootPath, 'note.md'), 'さらに変更後の内容', 'utf-8')

    const previewHandler = getHandler<RestorePreviewResponse>(RESTORE_PREVIEW_CHANNEL)
    const previewResult = await previewHandler(fakeEvent, {
      rootPath,
      checkpointId,
      filePath: 'note.md'
    })
    expect(previewResult.ok).toBe(true)
    if (previewResult.ok) {
      expect(previewResult.data.diff.kind).toBe('text')
    }

    const applyHandler = getHandler<RestoreApplySingleFileResponse>(
      RESTORE_APPLY_SINGLE_FILE_CHANNEL
    )
    const applyResult = await applyHandler(fakeEvent, {
      rootPath,
      projectId: 'project-001',
      checkpointId,
      filePath: 'note.md'
    })

    expect(applyResult.ok).toBe(true)
    if (applyResult.ok) {
      expect(applyResult.data.journalStatus).toBe('completed')
      expect(applyResult.data.applied).toBe(true)
      expect(typeof applyResult.data.beforeRestoreCheckpointId).toBe('string')

      // 2026-07-28修正（FIX-004）: 退避チェックポイントIDがjournalへ永続化されていることを確認する
      const persistedJournal = await readOnlyOperationJournal(rootPath)
      expect(persistedJournal.beforeRestoreCheckpointId).toBe(
        applyResult.data.beforeRestoreCheckpointId
      )
      expect(persistedJournal.status).toBe('completed')
    }

    const content = await readFile(path.join(rootPath, 'note.md'), 'utf-8')
    expect(content).toBe('元の内容')
  })

  it('異常系: 保護パスに一致するファイルはconfirmProtectedPathなしでは拒否され、確認後に成功する（FIX-007）', async () => {
    const checkpointId = await createSourceCheckpoint(rootPath, db)
    await writeFile(path.join(rootPath, 'note.md'), 'さらに変更後の内容', 'utf-8')
    await createConfigStore(rootPath).writeConfig({
      ...EMPTY_PROJECT_CONFIG,
      protectedPaths: ['note.md']
    })

    const applyHandler = getHandler<RestoreApplySingleFileResponse>(
      RESTORE_APPLY_SINGLE_FILE_CHANNEL
    )
    const rejectedResult = await applyHandler(fakeEvent, {
      rootPath,
      projectId: 'project-001',
      checkpointId,
      filePath: 'note.md'
    })

    expect(rejectedResult.ok).toBe(false)
    if (!rejectedResult.ok) {
      expect(rejectedResult.error.code).toBe('PROTECTED_PATH')
    }
    expect(await readFile(path.join(rootPath, 'note.md'), 'utf-8')).toBe('さらに変更後の内容')

    const confirmedResult = await applyHandler(fakeEvent, {
      rootPath,
      projectId: 'project-001',
      checkpointId,
      filePath: 'note.md',
      confirmProtectedPath: true
    })

    expect(confirmedResult.ok).toBe(true)
    expect(await readFile(path.join(rootPath, 'note.md'), 'utf-8')).toBe('元の内容')
  })

  it('異常系: 現在のファイルが削除済みの場合はFILE_CONFLICTで拒否され、退避チェックポイントも作成されない（FIX-006）', async () => {
    const checkpointId = await createSourceCheckpoint(rootPath, db)
    await unlink(path.join(rootPath, 'note.md'))

    const applyHandler = getHandler<RestoreApplySingleFileResponse>(
      RESTORE_APPLY_SINGLE_FILE_CHANNEL
    )
    const result = await applyHandler(fakeEvent, {
      rootPath,
      projectId: 'project-001',
      checkpointId,
      filePath: 'note.md'
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('FILE_CONFLICT')
    }

    const operationsDirPath = path.join(rootPath, '.researchflow', 'history', 'operations')
    await expect(readdir(operationsDirPath)).rejects.toThrow()
  })

  it('異常系: ロック取得中に復元を試みると拒否され、ファイル内容は変化しない', async () => {
    const checkpointId = await createSourceCheckpoint(rootPath, db)
    await writeFile(path.join(rootPath, 'note.md'), 'さらに変更後の内容', 'utf-8')

    await acquireRestoreLock(rootPath)
    try {
      const applyHandler = getHandler<RestoreApplySingleFileResponse>(
        RESTORE_APPLY_SINGLE_FILE_CHANNEL
      )
      const applyResult = await applyHandler(fakeEvent, {
        rootPath,
        projectId: 'project-001',
        checkpointId,
        filePath: 'note.md'
      })

      expect(applyResult.ok).toBe(false)
      if (!applyResult.ok) {
        expect(applyResult.error.message).toContain('RESTORE_LOCKED')
      }

      const content = await readFile(path.join(rootPath, 'note.md'), 'utf-8')
      expect(content).toBe('さらに変更後の内容')
    } finally {
      await releaseRestoreLock(rootPath)
    }
  })

  it('異常系: 存在しないcheckpointIdへの復元プレビューはエラーになる', async () => {
    const previewHandler = getHandler<RestorePreviewResponse>(RESTORE_PREVIEW_CHANNEL)

    const result = await previewHandler(fakeEvent, {
      rootPath,
      checkpointId: 'unknown-checkpoint',
      filePath: 'note.md'
    })

    expect(result.ok).toBe(false)
  })
})
