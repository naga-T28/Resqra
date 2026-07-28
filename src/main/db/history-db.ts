import { mkdirSync } from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { MIGRATIONS } from './migrations'

export type HistoryDb = Database.Database

/** `.researchflow/history/history.db`のパス（design.md 4.1節）。 */
export function getHistoryDbFilePath(rootPath: string): string {
  return path.join(rootPath, '.researchflow', 'history', 'history.db')
}

/**
 * 未適用のマイグレーションのみを順に適用する（冪等）。適用済みバージョンは
 * `schema_migrations`テーブルで管理する。TASK-025で確認したとおり`better-sqlite3`
 * はNode-API採用でElectron向けの再ビルドを要さない。
 */
export function runMigrations(db: HistoryDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `)

  const appliedVersions = new Set(
    db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((row) => (row as { version: number }).version)
  )

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue
    }
    const applyMigration = db.transaction(() => {
      migration.up(db)
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        migration.version,
        new Date().toISOString()
      )
    })
    applyMigration()
  }
}

/**
 * requirements.md 15.8節・26章、design.md 4.1〜4.3節の履歴DB接続。
 * `.researchflow/history/`が存在しない場合は作成し、未適用のマイグレーションを
 * 適用してから接続を返す。呼び出し側は使用後に`close()`すること。
 */
export function openHistoryDb(rootPath: string): HistoryDb {
  const dbFilePath = getHistoryDbFilePath(rootPath)
  mkdirSync(path.dirname(dbFilePath), { recursive: true })

  const db = new Database(dbFilePath)
  db.pragma('journal_mode = WAL')
  runMigrations(db)
  return db
}
