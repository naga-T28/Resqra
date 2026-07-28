import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  getCheckpointDetail,
  listCheckpoints,
  readFileAtCheckpoint
} from '../../../src/main/history/query'
import { commitManifest, type CheckpointMetadata } from '../../../src/main/history/manifest'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'
import { reindexHistoryDb } from '../../../src/main/history/reindex'

function buildCheckpoint(overrides: Partial<CheckpointMetadata> = {}): CheckpointMetadata {
  return {
    id: 'checkpoint-001',
    projectId: 'project-001',
    parentCheckpointId: null,
    type: 'manual',
    title: 'サンプルチェックポイント',
    description: '説明文',
    taskId: null,
    researchSessionId: null,
    createdBy: 'user',
    createdAt: '2026-07-27T00:00:00.000Z',
    fileCount: 1,
    addedLines: 1,
    deletedLines: 0,
    isMilestone: false,
    ...overrides
  }
}

describe('listCheckpoints / getCheckpointDetail / readFileAtCheckpoint（TASK-043の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-history-query-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    db = openHistoryDb(projectRootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  async function seedCheckpoint(overrides: Partial<CheckpointMetadata> = {}): Promise<void> {
    await commitManifest(projectRootPath, {
      checkpoint: buildCheckpoint(overrides),
      files: [{ relativePath: 'a.md', content: 'A', mimeType: 'text/plain', storageMode: 'full' }]
    })
  }

  it('正常系: 複数チェックポイント作成後、一覧が新しい順で返る', async () => {
    await seedCheckpoint({ id: 'checkpoint-001', createdAt: '2026-07-27T00:00:00.000Z' })
    await seedCheckpoint({ id: 'checkpoint-002', createdAt: '2026-07-28T00:00:00.000Z' })
    await reindexHistoryDb(projectRootPath, db)

    const entries = listCheckpoints(db, 'project-001')

    expect(entries.map((entry) => entry.id)).toEqual(['checkpoint-002', 'checkpoint-001'])
  })

  it('正常系: taskIdで絞り込むと一致するチェックポイントのみ返る', async () => {
    await seedCheckpoint({ id: 'checkpoint-001', taskId: 'TASK-001' })
    await seedCheckpoint({ id: 'checkpoint-002', taskId: 'TASK-002' })
    await reindexHistoryDb(projectRootPath, db)

    const entries = listCheckpoints(db, 'project-001', { taskId: 'TASK-001' })

    expect(entries.map((entry) => entry.id)).toEqual(['checkpoint-001'])
  })

  it('正常系: dateで絞り込むと該当日付のチェックポイントのみ返る', async () => {
    await seedCheckpoint({ id: 'checkpoint-001', createdAt: '2026-07-27T10:00:00.000Z' })
    await seedCheckpoint({ id: 'checkpoint-002', createdAt: '2026-07-28T10:00:00.000Z' })
    await reindexHistoryDb(projectRootPath, db)

    const entries = listCheckpoints(db, 'project-001', { date: '2026-07-27' })

    expect(entries.map((entry) => entry.id)).toEqual(['checkpoint-001'])
  })

  it('異常系: 一致するチェックポイントがない場合は空配列を返す', async () => {
    await seedCheckpoint({ id: 'checkpoint-001' })
    await reindexHistoryDb(projectRootPath, db)

    const entries = listCheckpoints(db, 'project-001', { taskId: 'TASK-999' })

    expect(entries).toEqual([])
  })

  it('正常系: 詳細取得で変更ファイル一覧・追加削除行数・作成日時が返る', async () => {
    await seedCheckpoint({ id: 'checkpoint-001', addedLines: 3, deletedLines: 1 })
    await reindexHistoryDb(projectRootPath, db)

    const detail = getCheckpointDetail(db, 'checkpoint-001')

    expect(detail).not.toBeNull()
    expect(detail?.addedLines).toBe(3)
    expect(detail?.deletedLines).toBe(1)
    expect(detail?.createdAt).toBe('2026-07-27T00:00:00.000Z')
    expect(detail?.files).toEqual([
      expect.objectContaining({ filePath: 'a.md', changeType: 'unknown' })
    ])
  })

  it('異常系: 存在しないチェックポイントIDの詳細取得はnullを返す', () => {
    const detail = getCheckpointDetail(db, 'checkpoint-does-not-exist')

    expect(detail).toBeNull()
  })

  it('正常系: readFileAtCheckpointがチェックポイント時点のファイル内容を返す', async () => {
    await seedCheckpoint({ id: 'checkpoint-001' })
    await reindexHistoryDb(projectRootPath, db)

    const result = await readFileAtCheckpoint(projectRootPath, db, 'checkpoint-001', 'a.md')

    expect(result).toEqual({ ok: true, content: 'A' })
  })

  it('異常系: 存在しないチェックポイントIDを指定するとCHECKPOINT_NOT_FOUNDを返す', async () => {
    const result = await readFileAtCheckpoint(projectRootPath, db, 'checkpoint-999', 'a.md')

    expect(result).toEqual({ ok: false, reason: 'CHECKPOINT_NOT_FOUND' })
  })

  it('異常系: 存在するチェックポイントで存在しないファイルパスを指定するとFILE_NOT_FOUNDを返す', async () => {
    await seedCheckpoint({ id: 'checkpoint-001' })
    await reindexHistoryDb(projectRootPath, db)

    const result = await readFileAtCheckpoint(projectRootPath, db, 'checkpoint-001', 'missing.md')

    expect(result).toEqual({ ok: false, reason: 'FILE_NOT_FOUND' })
  })
})
