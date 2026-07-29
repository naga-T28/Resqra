import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'
import { writeFileContent } from '../../../src/main/fs/file-content'
import { createCheckpoint } from '../../../src/main/history/create-checkpoint'
import { applyApprovedPatches } from '../../../src/main/agent/patch-apply'
import { applyRestore } from '../../../src/main/history/restore-apply'
import { acquireRestoreLock, releaseRestoreLock } from '../../../src/main/history/restore-lock'
import { saveObject } from '../../../src/main/history/object-store'
import {
  createRestoreJournal,
  transitionRestoreJournal
} from '../../../src/main/history/restore-journal'
import type { CheckpointManifest } from '../../../src/main/history/manifest'

describe('復元排他ロックの既存関数への統合（TASK-061）', () => {
  let rootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    rootPath = await mkdtemp(path.join(tmpdir(), 'resqra-restore-lock-integration-test-'))
    db = openHistoryDb(rootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(rootPath, { recursive: true, force: true })
  })

  it('異常系: ロック取得中はwriteFileContentが拒否され、解放後は成功する', async () => {
    await acquireRestoreLock(rootPath)

    const lockedResult = await writeFileContent(rootPath, 'note.md', '本文')
    expect(lockedResult).toEqual({ ok: false, reason: 'RESTORE_LOCKED' })

    await releaseRestoreLock(rootPath)

    const unlockedResult = await writeFileContent(rootPath, 'note.md', '本文')
    expect(unlockedResult).toEqual({ ok: true })
  })

  it('異常系: ロック取得中はcreateCheckpointが拒否され、解放後は成功する', async () => {
    await writeFile(path.join(rootPath, 'note.md'), '本文', 'utf-8')
    await acquireRestoreLock(rootPath)

    const lockedResult = await createCheckpoint(rootPath, db, {
      projectId: 'project-001',
      title: 'ロック中の試行',
      description: '',
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: ['note.md']
    })
    expect(lockedResult).toEqual({ ok: false, reason: 'RESTORE_LOCKED' })

    await releaseRestoreLock(rootPath)

    const unlockedResult = await createCheckpoint(rootPath, db, {
      projectId: 'project-001',
      title: 'ロック解放後の作成',
      description: '',
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: ['note.md']
    })
    expect(unlockedResult.ok).toBe(true)
  })

  it('異常系: ロック取得中はapplyApprovedPatchesが拒否され、解放後は成功する', async () => {
    await writeFile(path.join(rootPath, 'note.md'), '元の内容', 'utf-8')
    await acquireRestoreLock(rootPath)

    const lockedResult = await applyApprovedPatches(db, 'ask-before-edit', {
      rootPath,
      projectId: 'project-001',
      taskId: null,
      patches: [{ relativePath: 'note.md', newContent: 'AIによる変更' }]
    })
    expect(lockedResult).toEqual({ ok: false, reason: 'RESTORE_LOCKED' })
    const contentWhileLocked = await readFile(path.join(rootPath, 'note.md'), 'utf-8')
    expect(contentWhileLocked).toBe('元の内容')

    await releaseRestoreLock(rootPath)

    const unlockedResult = await applyApprovedPatches(db, 'ask-before-edit', {
      rootPath,
      projectId: 'project-001',
      taskId: null,
      patches: [{ relativePath: 'note.md', newContent: 'AIによる変更' }]
    })
    expect(unlockedResult.ok).toBe(true)
  })

  it('異常系: ロックが既に取得されている状態でapplyRestoreを呼び出すと例外になり、既存ロックは維持される', async () => {
    await writeFile(path.join(rootPath, 'note.md'), '編集後の内容', 'utf-8')
    const contentHash = await saveObject(rootPath, '復元後の内容')
    const manifest: CheckpointManifest = {
      formatVersion: 1,
      checkpoint: {
        id: 'cp-source',
        projectId: 'project-001',
        parentCheckpointId: null,
        type: 'manual',
        title: 'source',
        description: '',
        taskId: null,
        researchSessionId: null,
        createdBy: 'user',
        createdAt: new Date().toISOString(),
        fileCount: 1,
        addedLines: 0,
        deletedLines: 0,
        isMilestone: false
      },
      files: [
        {
          relativePath: 'note.md',
          contentHash,
          fileSize: 100,
          mimeType: 'text/plain',
          storageMode: 'full'
        }
      ]
    }
    const preparing = createRestoreJournal({
      operationId: 'op-locked',
      targetRelativePaths: ['note.md']
    })
    const readyResult = transitionRestoreJournal(preparing, 'ready')
    if (!readyResult.ok) throw new Error('unexpected')

    await acquireRestoreLock(rootPath)

    await expect(applyRestore(rootPath, readyResult.journal, manifest)).rejects.toThrow()

    const contentWhileLocked = await readFile(path.join(rootPath, 'note.md'), 'utf-8')
    expect(contentWhileLocked).toBe('編集後の内容')

    await releaseRestoreLock(rootPath)

    const result = await applyRestore(rootPath, readyResult.journal, manifest)
    expect(result.journal.status).toBe('completed')
  })
})
