import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  getHistoryDbFilePath,
  openHistoryDb,
  runMigrations,
  type HistoryDb
} from '../../../src/main/db/history-db'

const EXPECTED_TABLES = [
  'projects',
  'task_index',
  'research_sessions',
  'agent_sessions',
  'checkpoints',
  'checkpoint_files',
  'file_objects',
  'restore_operations'
]

function listTableNames(db: HistoryDb): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[]
  return rows.map((row) => row.name).sort()
}

describe('openHistoryDb（履歴DB接続・マイグレーション統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let db: HistoryDb | null

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-history-db-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    db = null
  })

  afterEach(async () => {
    db?.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 存在しないプロジェクトディレクトリに対しても history.db が作成される', () => {
    db = openHistoryDb(projectRootPath)

    const expectedPath = getHistoryDbFilePath(projectRootPath)
    expect(existsSync(expectedPath)).toBe(true)
  })

  it('正常系: design.md 4.2節の8テーブルすべてが存在する', () => {
    db = openHistoryDb(projectRootPath)

    const tableNames = listTableNames(db)
    for (const expectedTable of EXPECTED_TABLES) {
      expect(tableNames).toContain(expectedTable)
    }
  })

  it('正常系: 主要カラムが存在する（checkpoints/checkpoint_files/file_objects）', () => {
    db = openHistoryDb(projectRootPath)

    const checkpointColumns = (
      db.prepare('PRAGMA table_info(checkpoints)').all() as { name: string }[]
    ).map((row) => row.name)
    expect(checkpointColumns).toEqual(
      expect.arrayContaining(['id', 'project_id', 'parent_checkpoint_id', 'is_milestone'])
    )

    const checkpointFileColumns = (
      db.prepare('PRAGMA table_info(checkpoint_files)').all() as { name: string }[]
    ).map((row) => row.name)
    expect(checkpointFileColumns).toEqual(
      expect.arrayContaining(['checkpoint_id', 'file_path', 'content_hash', 'storage_mode'])
    )

    const fileObjectColumns = (
      db.prepare('PRAGMA table_info(file_objects)').all() as { name: string }[]
    ).map((row) => row.name)
    expect(fileObjectColumns).toEqual(
      expect.arrayContaining(['content_hash', 'storage_path', 'integrity_status'])
    )
  })

  it('正常系: schema_migrations にバージョン1が記録される', () => {
    db = openHistoryDb(projectRootPath)

    const rows = db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]
    expect(rows).toEqual([{ version: 1 }])
  })

  it('冪等性: 同じ初期化処理を2回実行してもエラーにならず、テーブル構成が変化しない', () => {
    db = openHistoryDb(projectRootPath)
    const tablesAfterFirstOpen = listTableNames(db)

    expect(() => runMigrations(db!)).not.toThrow()
    const tablesAfterSecondRun = listTableNames(db)

    expect(tablesAfterSecondRun).toEqual(tablesAfterFirstOpen)
    const migrationRows = db.prepare('SELECT version FROM schema_migrations').all()
    expect(migrationRows).toEqual([{ version: 1 }])
  })

  it('冪等性: 同じrootPathに対してopenHistoryDbを2回呼び出してもエラーにならない', () => {
    db = openHistoryDb(projectRootPath)
    db.close()

    expect(() => {
      db = openHistoryDb(projectRootPath)
    }).not.toThrow()
    expect(listTableNames(db!)).toEqual(expect.arrayContaining(EXPECTED_TABLES))
  })

  it('異常系: 存在しないテーブルへのクエリはエラーになる（スキーマ外の操作は保護されない）', () => {
    db = openHistoryDb(projectRootPath)

    expect(() => db!.prepare('SELECT * FROM does_not_exist').all()).toThrow()
  })
})
