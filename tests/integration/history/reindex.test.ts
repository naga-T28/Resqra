import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { reindexHistoryDb } from '../../../src/main/history/reindex'
import {
  commitManifest,
  getManifestFilePath,
  type CheckpointMetadata
} from '../../../src/main/history/manifest'
import {
  getObjectsDirPath,
  getObjectRelativeStoragePath
} from '../../../src/main/history/object-store'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'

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

describe('reindexHistoryDb（TASK-040、manifest整合性検証+SQLite再索引の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-reindex-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    db = openHistoryDb(projectRootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: history.db相当のDBが空の状態で再索引すると、既存の全manifestからcheckpoints一覧が復元される', async () => {
    await commitManifest(projectRootPath, {
      checkpoint: buildCheckpoint({ id: 'checkpoint-001' }),
      files: [{ relativePath: 'a.md', content: 'A', mimeType: 'text/plain', storageMode: 'full' }]
    })
    await commitManifest(projectRootPath, {
      checkpoint: buildCheckpoint({ id: 'checkpoint-002' }),
      files: [{ relativePath: 'b.md', content: 'B', mimeType: 'text/plain', storageMode: 'full' }]
    })

    const result = await reindexHistoryDb(projectRootPath, db)

    expect(result).toEqual({
      restoredCheckpointCount: 2,
      degradedCheckpointIds: [],
      rejectedManifestIds: []
    })

    const rows = db.prepare('SELECT id FROM checkpoints ORDER BY id').all() as { id: string }[]
    expect(rows.map((row) => row.id)).toEqual(['checkpoint-001', 'checkpoint-002'])

    const fileRows = db
      .prepare('SELECT file_path FROM checkpoint_files WHERE checkpoint_id = ?')
      .all('checkpoint-001') as { file_path: string }[]
    expect(fileRows).toEqual([{ file_path: 'a.md' }])
  })

  it('異常系: 参照オブジェクトが欠損しているmanifestは、閲覧のみ許可の状態（degraded）としてマークされる', async () => {
    const { manifest } = await commitManifest(projectRootPath, {
      checkpoint: buildCheckpoint({ id: 'checkpoint-001' }),
      files: [{ relativePath: 'a.md', content: 'A', mimeType: 'text/plain', storageMode: 'full' }]
    })
    const contentHash = manifest.files[0]!.contentHash
    const objectFilePath = path.join(
      getObjectsDirPath(projectRootPath),
      getObjectRelativeStoragePath(contentHash)
    )
    await unlink(objectFilePath)

    const result = await reindexHistoryDb(projectRootPath, db)

    expect(result.restoredCheckpointCount).toBe(1)
    expect(result.degradedCheckpointIds).toEqual(['checkpoint-001'])
    expect(result.rejectedManifestIds).toEqual([])

    const checkpointRow = db
      .prepare('SELECT id FROM checkpoints WHERE id = ?')
      .get('checkpoint-001')
    expect(checkpointRow).toBeDefined()

    const objectRow = db
      .prepare('SELECT content_hash FROM file_objects WHERE content_hash = ?')
      .get(contentHash)
    expect(objectRow).toBeUndefined()
  })

  it('異常系: ハッシュが一致しない（改ざんされた）manifestは再索引時に除外され、正常なチェックポイントと区別される', async () => {
    await commitManifest(projectRootPath, {
      checkpoint: buildCheckpoint({ id: 'checkpoint-001' }),
      files: [{ relativePath: 'a.md', content: 'A', mimeType: 'text/plain', storageMode: 'full' }]
    })
    await commitManifest(projectRootPath, {
      checkpoint: buildCheckpoint({ id: 'checkpoint-002' }),
      files: [{ relativePath: 'b.md', content: 'B', mimeType: 'text/plain', storageMode: 'full' }]
    })

    const tamperedManifestFilePath = getManifestFilePath(projectRootPath, 'checkpoint-002')
    await writeFile(tamperedManifestFilePath, '{"formatVersion":1,"tampered":true}', 'utf-8')

    const result = await reindexHistoryDb(projectRootPath, db)

    expect(result.restoredCheckpointCount).toBe(1)
    expect(result.rejectedManifestIds).toEqual(['checkpoint-002'])

    const rows = db.prepare('SELECT id FROM checkpoints ORDER BY id').all() as { id: string }[]
    expect(rows.map((row) => row.id)).toEqual(['checkpoint-001'])
  })

  it('境界値: manifestが1件も存在しない場合、空の結果が返りエラーにならない', async () => {
    const result = await reindexHistoryDb(projectRootPath, db)

    expect(result).toEqual({
      restoredCheckpointCount: 0,
      degradedCheckpointIds: [],
      rejectedManifestIds: []
    })
  })
})
