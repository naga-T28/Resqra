import type { HistoryDb } from '../db/history-db'
import { loadObject } from './object-store'

export interface CheckpointListEntry {
  readonly id: string
  readonly parentCheckpointId: string | null
  readonly type: string
  readonly title: string
  readonly description: string
  readonly taskId: string | null
  readonly createdBy: string
  readonly createdAt: string
  readonly fileCount: number
  readonly addedLines: number
  readonly deletedLines: number
  readonly isMilestone: boolean
}

export interface ListCheckpointsFilter {
  readonly taskId?: string
  readonly type?: string
  /** `YYYY-MM-DD`形式。`created_at`の日付部分が一致するチェックポイントのみに絞り込む。 */
  readonly date?: string
}

interface CheckpointRow {
  readonly id: string
  readonly parent_checkpoint_id: string | null
  readonly type: string
  readonly title: string
  readonly description: string
  readonly task_id: string | null
  readonly created_by: string
  readonly created_at: string
  readonly file_count: number
  readonly added_lines: number
  readonly deleted_lines: number
  readonly is_milestone: number
}

function toListEntry(row: CheckpointRow): CheckpointListEntry {
  return {
    id: row.id,
    parentCheckpointId: row.parent_checkpoint_id,
    type: row.type,
    title: row.title,
    description: row.description,
    taskId: row.task_id,
    createdBy: row.created_by,
    createdAt: row.created_at,
    fileCount: row.file_count,
    addedLines: row.added_lines,
    deletedLines: row.deleted_lines,
    isMilestone: row.is_milestone === 1
  }
}

/**
 * requirements.md 15.5節のチェックポイント一覧。`project_id`で対象を絞り、
 * 新しい順（`created_at DESC`）に返す。日付/TASK/種別での絞り込みに対応する。
 */
export function listCheckpoints(
  db: HistoryDb,
  projectId: string,
  filter: ListCheckpointsFilter = {}
): readonly CheckpointListEntry[] {
  const conditions = ['project_id = @projectId']
  const params: Record<string, string> = { projectId }

  if (filter.taskId) {
    conditions.push('task_id = @taskId')
    params.taskId = filter.taskId
  }
  if (filter.type) {
    conditions.push('type = @type')
    params.type = filter.type
  }
  if (filter.date) {
    conditions.push('substr(created_at, 1, 10) = @date')
    params.date = filter.date
  }

  const rows = db
    .prepare(`SELECT * FROM checkpoints WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC`)
    .all(params) as CheckpointRow[]

  return rows.map(toListEntry)
}

export interface CheckpointFileEntry {
  readonly filePath: string
  readonly contentHash: string
  readonly changeType: string
  readonly fileSize: number | null
  readonly mimeType: string | null
}

export interface CheckpointDetail extends CheckpointListEntry {
  readonly files: readonly CheckpointFileEntry[]
}

interface CheckpointFileRow {
  readonly file_path: string
  readonly content_hash: string
  readonly change_type: string
  readonly file_size: number | null
  readonly mime_type: string | null
}

/** requirements.md 15.5節のチェックポイント詳細。存在しないIDの場合は`null`を返す。 */
export function getCheckpointDetail(db: HistoryDb, checkpointId: string): CheckpointDetail | null {
  const checkpointRow = db
    .prepare('SELECT * FROM checkpoints WHERE id = @checkpointId')
    .get({ checkpointId }) as CheckpointRow | undefined
  if (!checkpointRow) {
    return null
  }

  const fileRows = db
    .prepare(
      'SELECT file_path, content_hash, change_type, file_size, mime_type FROM checkpoint_files WHERE checkpoint_id = @checkpointId'
    )
    .all({ checkpointId }) as CheckpointFileRow[]

  return {
    ...toListEntry(checkpointRow),
    files: fileRows.map((row) => ({
      filePath: row.file_path,
      contentHash: row.content_hash,
      changeType: row.change_type,
      fileSize: row.file_size,
      mimeType: row.mime_type
    }))
  }
}

export interface ReadFileAtCheckpointSuccess {
  readonly ok: true
  readonly content: string
}

export interface ReadFileAtCheckpointFailure {
  readonly ok: false
  readonly reason: 'CHECKPOINT_NOT_FOUND' | 'FILE_NOT_FOUND'
}

export type ReadFileAtCheckpointResult = ReadFileAtCheckpointSuccess | ReadFileAtCheckpointFailure

/**
 * requirements.md 15.5節の「任意時点のファイル内容の読み取り専用閲覧」。
 * オブジェクトストア（TASK-032）からテキストとして復元する（バイナリ内容の
 * 適切な表示は本関数の対象外、TASK-039と同様の簡易実装）。
 */
export async function readFileAtCheckpoint(
  rootPath: string,
  db: HistoryDb,
  checkpointId: string,
  filePath: string
): Promise<ReadFileAtCheckpointResult> {
  const checkpointRow = db
    .prepare('SELECT id FROM checkpoints WHERE id = @checkpointId')
    .get({ checkpointId })
  if (!checkpointRow) {
    return { ok: false, reason: 'CHECKPOINT_NOT_FOUND' }
  }

  const fileRow = db
    .prepare(
      'SELECT content_hash FROM checkpoint_files WHERE checkpoint_id = @checkpointId AND file_path = @filePath'
    )
    .get({ checkpointId, filePath }) as { content_hash: string } | undefined
  if (!fileRow) {
    return { ok: false, reason: 'FILE_NOT_FOUND' }
  }

  const buffer = await loadObject(rootPath, fileRow.content_hash)
  return { ok: true, content: buffer.toString('utf-8') }
}
