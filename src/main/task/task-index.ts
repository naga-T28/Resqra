import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import type Database from 'better-sqlite3'
import { extractTaskId } from './id-generator'

export interface TaskIndexEntry {
  readonly taskId: string
  readonly filePath: string
  readonly title: string
  readonly status: string
  readonly priority: string | null
  readonly phase: string | null
  readonly dueDate: string | null
  readonly updatedAt: string
}

const DEFAULT_STATUS = 'backlog'
const FRONT_MATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/
const FRONT_MATTER_FIELD_PATTERN = /^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/

function stripQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }
  return value
}

/**
 * requirements.md 10.2節の標準テンプレート（フラットなスカラーフィールドのみ）を対象にした
 * 簡易Front Matter解析。`depends_on`のようなリスト値は空文字列として無視し、YAMLパーサーを
 * 新規導入せずに済ませる（変更量を最小限にする方針）。
 */
function extractFrontMatterFields(content: string): Record<string, string> | null {
  const match = FRONT_MATTER_PATTERN.exec(content)
  if (!match) {
    return null
  }

  const fields: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const fieldMatch = FRONT_MATTER_FIELD_PATTERN.exec(line)
    if (!fieldMatch) {
      continue
    }
    const [, key, rawValue] = fieldMatch
    const value = rawValue.trim()
    if (value === '') {
      continue
    }
    fields[key] = stripQuotes(value)
  }
  return fields
}

/**
 * 1件のTASKファイルからインデックスエントリを組み立てる。Front Matterがない、または
 * `id`フィールドを欠く場合はファイル名（`TASK-XXX-slug.md`）からIDを補完する
 * （requirements.md 10.3節: Front Matterがないファイルもエラーにならず一覧表示する）。
 */
export function parseTaskFile(
  fileName: string,
  content: string,
  updatedAt: string
): TaskIndexEntry | null {
  const fields = extractFrontMatterFields(content)
  const taskId = fields?.['id'] ?? extractTaskId(fileName)
  if (!taskId) {
    return null
  }

  return {
    taskId,
    filePath: fileName,
    title: fields?.['title'] ?? fileName,
    status: fields?.['status'] ?? DEFAULT_STATUS,
    priority: fields?.['priority'] ?? null,
    phase: fields?.['phase'] ?? null,
    dueDate: fields?.['dueDate'] ?? null,
    updatedAt
  }
}

/** `tasks/`配下のTASKファイル名一覧を取得する。TASK-037/038の作成・開始フローからも再利用する。 */
export async function listTaskFileNames(tasksDirPath: string): Promise<string[]> {
  try {
    const dirents = await readdir(tasksDirPath, { withFileTypes: true })
    return dirents
      .filter((dirent) => dirent.isFile() && dirent.name.endsWith('.md'))
      .map((dirent) => dirent.name)
      .sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }
    throw error
  }
}

/**
 * `tasks/`配下を走査し、TASK-026の`task_index`テーブルを全削除→再挿入する形で
 * 再構築する（差分更新は行わない）。ファイル変更検知との自動連携は行わず、
 * 呼び出しごとに最新の状態を反映する手動トリガー方式とする。
 */
export async function rebuildTaskIndex(
  db: Database.Database,
  tasksDirPath: string
): Promise<readonly TaskIndexEntry[]> {
  const fileNames = await listTaskFileNames(tasksDirPath)
  const entries: TaskIndexEntry[] = []

  for (const fileName of fileNames) {
    const filePath = path.join(tasksDirPath, fileName)
    const [content, stats] = await Promise.all([readFile(filePath, 'utf-8'), stat(filePath)])
    const entry = parseTaskFile(fileName, content, stats.mtime.toISOString())
    if (entry) {
      entries.push(entry)
    }
  }

  const applyRebuild = db.transaction((rows: readonly TaskIndexEntry[]) => {
    db.exec('DELETE FROM task_index')
    const insert = db.prepare(
      'INSERT INTO task_index (task_id, file_path, title, status, priority, phase, due_date, updated_at) VALUES (@taskId, @filePath, @title, @status, @priority, @phase, @dueDate, @updatedAt)'
    )
    for (const row of rows) {
      insert.run(row)
    }
  })
  applyRebuild(entries)

  return entries
}
