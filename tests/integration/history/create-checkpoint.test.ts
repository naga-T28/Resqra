import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createCheckpoint,
  previewCheckpointChanges
} from '../../../src/main/history/create-checkpoint'
import { readManifest } from '../../../src/main/history/manifest'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'

describe('createCheckpoint / previewCheckpointChanges（TASK-039、チェックポイント作成フローの統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-checkpoint-create-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
    db = openHistoryDb(projectRootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 変更ファイルがある状態で作成すると、manifestとcheckpoints/checkpoint_filesの両方に反映される', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), '# メモ\n本文', 'utf-8')

    const result = await createCheckpoint(projectRootPath, db, {
      projectId: 'project-001',
      title: '最初のチェックポイント',
      description: '説明',
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: ['note.md']
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return

    const manifest = await readManifest(result.manifestFilePath)
    expect(manifest.checkpoint.id).toBe(result.checkpointId)
    expect(manifest.files).toHaveLength(1)
    expect(manifest.files[0]?.relativePath).toBe('note.md')

    const checkpointRow = db
      .prepare('SELECT * FROM checkpoints WHERE id = ?')
      .get(result.checkpointId) as { file_count: number; project_id: string } | undefined
    expect(checkpointRow?.project_id).toBe('project-001')
    expect(checkpointRow?.file_count).toBe(1)

    const fileRows = db
      .prepare('SELECT file_path, change_type FROM checkpoint_files WHERE checkpoint_id = ?')
      .all(result.checkpointId) as { file_path: string; change_type: string }[]
    expect(fileRows).toEqual([{ file_path: 'note.md', change_type: 'added' }])
  })

  it('正常系: 2回目の作成では、実際に変更されたファイル一覧とcheckpoint_filesが一致する', async () => {
    await writeFile(path.join(projectRootPath, 'a.md'), 'A', 'utf-8')
    await writeFile(path.join(projectRootPath, 'b.md'), 'B', 'utf-8')
    await createCheckpoint(projectRootPath, db, {
      projectId: 'project-001',
      title: '1回目',
      description: '',
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: ['a.md', 'b.md']
    })

    await writeFile(path.join(projectRootPath, 'b.md'), 'B更新', 'utf-8')
    const secondResult = await createCheckpoint(projectRootPath, db, {
      projectId: 'project-001',
      title: '2回目',
      description: '',
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: ['b.md']
    })
    expect(secondResult.ok).toBe(true)
    if (!secondResult.ok) return

    const fileRows = db
      .prepare('SELECT file_path, change_type FROM checkpoint_files WHERE checkpoint_id = ?')
      .all(secondResult.checkpointId) as { file_path: string; change_type: string }[]
    expect(fileRows).toEqual([{ file_path: 'b.md', change_type: 'modified' }])

    const checkpointRow = db
      .prepare('SELECT parent_checkpoint_id AS parentCheckpointId FROM checkpoints WHERE id = ?')
      .get(secondResult.checkpointId) as { parentCheckpointId: string | null } | undefined
    expect(checkpointRow?.parentCheckpointId).not.toBeNull()
  })

  it('異常系: 変更ファイルがない状態で作成を試みるとNO_CHANGESでブロックされる', async () => {
    const result = await createCheckpoint(projectRootPath, db, {
      projectId: 'project-001',
      title: '空のチェックポイント',
      description: '',
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: []
    })

    expect(result).toEqual({ ok: false, reason: 'NO_CHANGES' })

    const countRow = db.prepare('SELECT COUNT(*) AS count FROM checkpoints').get() as {
      count: number
    }
    expect(countRow.count).toBe(0)
  })

  it('正常系: previewCheckpointChangesが追加行数・削除行数を含む差分プレビューを返す', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), 'line1\nline2\nline3', 'utf-8')

    const preview = await previewCheckpointChanges(projectRootPath, db, 'project-001', ['note.md'])

    expect(preview.hasChanges).toBe(true)
    // 前バージョンが存在しない場合、空バッファは1行の空文字列として扱われる（diff-engineの既存仕様）ため、
    // その1行が`removed`、新規の3行が`added`として計算される。
    expect(preview.files).toEqual([
      { relativePath: 'note.md', changeType: 'added', addedLines: 3, deletedLines: 1 }
    ])
    expect(preview.totalAddedLines).toBe(3)
    expect(preview.totalDeletedLines).toBe(1)
  })

  it('異常系: 変更ファイルが0件の場合、previewCheckpointChangesはhasChanges: falseを返す', async () => {
    const preview = await previewCheckpointChanges(projectRootPath, db, 'project-001', [])

    expect(preview).toEqual({
      hasChanges: false,
      files: [],
      totalAddedLines: 0,
      totalDeletedLines: 0
    })
  })
})
