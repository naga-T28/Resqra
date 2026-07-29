import { randomUUID } from 'node:crypto'
import { promises as fsPromises } from 'node:fs'
import type { HistoryDb } from '../db/history-db'
import { resolveRealPathWithinRoot } from '../security/path-guard'
import { isRestoreLocked } from './restore-lock'
import { computeDiff, type DiffResult } from './diff-engine'
import {
  commitManifest,
  type CheckpointCreatedBy,
  type CheckpointMetadata,
  type CheckpointType,
  type ManifestFileInput
} from './manifest'
import { loadObject } from './object-store'

export interface CheckpointFileChange {
  readonly relativePath: string
  readonly changeType: 'added' | 'modified'
  readonly addedLines: number
  readonly deletedLines: number
}

interface ComputedFileChange extends CheckpointFileChange {
  readonly currentBuffer: Buffer
  readonly mimeType: string
}

function countDiffLines(diff: DiffResult): { addedLines: number; deletedLines: number } {
  if (diff.kind === 'binary') {
    return { addedLines: 0, deletedLines: 0 }
  }
  let addedLines = 0
  let deletedLines = 0
  for (const line of diff.lines) {
    if (line.type === 'added') addedLines += 1
    if (line.type === 'removed') deletedLines += 1
  }
  return { addedLines, deletedLines }
}

function findLatestCheckpointId(db: HistoryDb, projectId: string): string | null {
  const row = db
    .prepare('SELECT id FROM checkpoints WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(projectId) as { id: string } | undefined
  return row?.id ?? null
}

function findPreviousContentHash(
  db: HistoryDb,
  projectId: string,
  relativePath: string
): string | null {
  const row = db
    .prepare(
      `SELECT cf.content_hash AS contentHash
       FROM checkpoint_files cf
       JOIN checkpoints c ON c.id = cf.checkpoint_id
       WHERE c.project_id = ? AND cf.file_path = ?
       ORDER BY c.created_at DESC LIMIT 1`
    )
    .get(projectId, relativePath) as { contentHash: string } | undefined
  return row?.contentHash ?? null
}

async function readFileBuffer(rootPath: string, relativePath: string): Promise<Buffer> {
  const resolved = await resolveRealPathWithinRoot(rootPath, relativePath)
  if (!resolved.ok) {
    throw new Error(`path outside root: ${relativePath}`)
  }
  return fsPromises.readFile(resolved.absolutePath)
}

/**
 * 直前のチェックポイント（同一`relativePath`の最新`checkpoint_files`レコード）を基準に
 * 差分を計算する。前のチェックポイントが存在しない場合は空バッファとの差分（＝全行追加）
 * として扱う。TASK-040の整合性検証・DB再構築は対象外（通常時の書込経路のみを対象とする）。
 */
async function computeFileChange(
  rootPath: string,
  db: HistoryDb,
  projectId: string,
  relativePath: string
): Promise<ComputedFileChange> {
  const previousContentHash = findPreviousContentHash(db, projectId, relativePath)
  const previousBuffer = previousContentHash
    ? await loadObject(rootPath, previousContentHash)
    : Buffer.alloc(0)
  const currentBuffer = await readFileBuffer(rootPath, relativePath)

  const diff = await computeDiff({ content: previousBuffer }, { content: currentBuffer })
  const { addedLines, deletedLines } = countDiffLines(diff)

  return {
    relativePath,
    changeType: previousContentHash ? 'modified' : 'added',
    addedLines,
    deletedLines,
    currentBuffer,
    mimeType: diff.kind === 'binary' ? 'application/octet-stream' : 'text/plain'
  }
}

export interface PreviewCheckpointChangesResult {
  readonly hasChanges: boolean
  readonly files: readonly CheckpointFileChange[]
  readonly totalAddedLines: number
  readonly totalDeletedLines: number
}

/** requirements.md 15.4節の「作成前に対象ファイルと差分を確認できる」に対応する確認用プレビュー。 */
export async function previewCheckpointChanges(
  rootPath: string,
  db: HistoryDb,
  projectId: string,
  changedRelativePaths: readonly string[]
): Promise<PreviewCheckpointChangesResult> {
  const changes = await Promise.all(
    changedRelativePaths.map((relativePath) =>
      computeFileChange(rootPath, db, projectId, relativePath)
    )
  )

  return {
    hasChanges: changes.length > 0,
    files: changes.map(({ relativePath, changeType, addedLines, deletedLines }) => ({
      relativePath,
      changeType,
      addedLines,
      deletedLines
    })),
    totalAddedLines: changes.reduce((sum, change) => sum + change.addedLines, 0),
    totalDeletedLines: changes.reduce((sum, change) => sum + change.deletedLines, 0)
  }
}

export interface CreateCheckpointInput {
  readonly projectId: string
  readonly title: string
  readonly description: string
  readonly type: CheckpointType
  readonly taskId: string | null
  readonly researchSessionId: string | null
  readonly createdBy: CheckpointCreatedBy
  readonly changedRelativePaths: readonly string[]
}

export interface CreateCheckpointSuccess {
  readonly ok: true
  readonly checkpointId: string
  readonly manifestFilePath: string
}

export interface CreateCheckpointFailure {
  readonly ok: false
  readonly reason: 'NO_CHANGES' | 'RESTORE_LOCKED'
}

export type CreateCheckpointResult = CreateCheckpointSuccess | CreateCheckpointFailure

export interface CreateCheckpointOptions {
  /**
   * 復元処理自身が排他ロックを保持した状態で、その復元専用の退避チェックポイント
   * （`before_restore`）を作成する場合に`true`を渡す。通常のチェックポイント作成
   * （TASK-039/044の呼び出し元）では指定しない（2026-07-28コードレビューFIX-004対応。
   * `restore:apply-single-file`がロックを先に取得してから退避チェックポイントを作る
   * 構成へ変更したため、下記の通常ロック確認をそのまま適用すると自分自身のロックで
   * 拒否されてしまうことを避けるためのバイパス）。
   */
  readonly skipRestoreLockCheck?: boolean
}

/**
 * requirements.md 15.4節・AC-008のチェックポイント作成。TASK-035の`commitManifest`で
 * manifest+オブジェクトストアへ書き込んだうえで、TASK-026のスキーマ
 * （`checkpoints`/`checkpoint_files`）へ同じ内容を反映する。変更ファイルが0件の場合は
 * `NO_CHANGES`で作成をブロックする。
 * requirements.md 15.6節・TASK-061: 復元処理中（排他ロック取得中）は作成を拒否する。
 * `options.skipRestoreLockCheck`が`true`の場合はこの確認を省略する。
 */
export async function createCheckpoint(
  rootPath: string,
  db: HistoryDb,
  input: CreateCheckpointInput,
  options: CreateCheckpointOptions = {}
): Promise<CreateCheckpointResult> {
  if (!options.skipRestoreLockCheck && (await isRestoreLocked(rootPath))) {
    return { ok: false, reason: 'RESTORE_LOCKED' }
  }
  if (input.changedRelativePaths.length === 0) {
    return { ok: false, reason: 'NO_CHANGES' }
  }

  const changes = await Promise.all(
    input.changedRelativePaths.map((relativePath) =>
      computeFileChange(rootPath, db, input.projectId, relativePath)
    )
  )

  const checkpoint: CheckpointMetadata = {
    id: randomUUID(),
    projectId: input.projectId,
    parentCheckpointId: findLatestCheckpointId(db, input.projectId),
    type: input.type,
    title: input.title,
    description: input.description,
    taskId: input.taskId,
    researchSessionId: input.researchSessionId,
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
    fileCount: changes.length,
    addedLines: changes.reduce((sum, change) => sum + change.addedLines, 0),
    deletedLines: changes.reduce((sum, change) => sum + change.deletedLines, 0),
    isMilestone: false
  }

  const manifestFiles: ManifestFileInput[] = changes.map((change) => ({
    relativePath: change.relativePath,
    content: change.currentBuffer,
    mimeType: change.mimeType,
    storageMode: 'full'
  }))

  const { manifestFilePath, manifest } = await commitManifest(rootPath, {
    checkpoint,
    files: manifestFiles
  })

  const changeTypeByPath = new Map(
    changes.map((change) => [change.relativePath, change.changeType])
  )

  const insertCheckpointRow = db.transaction(() => {
    db.prepare(
      `INSERT INTO checkpoints
        (id, project_id, parent_checkpoint_id, type, title, description, task_id,
         research_session_id, created_by, created_at, file_count, added_lines,
         deleted_lines, is_milestone)
       VALUES (@id, @projectId, @parentCheckpointId, @type, @title, @description, @taskId,
         @researchSessionId, @createdBy, @createdAt, @fileCount, @addedLines,
         @deletedLines, @isMilestone)`
    ).run({
      id: checkpoint.id,
      projectId: checkpoint.projectId,
      parentCheckpointId: checkpoint.parentCheckpointId,
      type: checkpoint.type,
      title: checkpoint.title,
      description: checkpoint.description,
      taskId: checkpoint.taskId,
      researchSessionId: checkpoint.researchSessionId,
      createdBy: checkpoint.createdBy,
      createdAt: checkpoint.createdAt,
      fileCount: checkpoint.fileCount,
      addedLines: checkpoint.addedLines,
      deletedLines: checkpoint.deletedLines,
      isMilestone: checkpoint.isMilestone ? 1 : 0
    })

    const insertFile = db.prepare(
      `INSERT INTO checkpoint_files
        (checkpoint_id, file_path, content_hash, change_type, previous_path, file_size,
         mime_type, storage_mode)
       VALUES (@checkpointId, @filePath, @contentHash, @changeType, NULL, @fileSize,
         @mimeType, @storageMode)`
    )
    for (const file of manifest.files) {
      insertFile.run({
        checkpointId: checkpoint.id,
        filePath: file.relativePath,
        contentHash: file.contentHash,
        changeType: changeTypeByPath.get(file.relativePath) ?? 'modified',
        fileSize: file.fileSize,
        mimeType: file.mimeType,
        storageMode: file.storageMode
      })
    }
  })
  insertCheckpointRow()

  return { ok: true, checkpointId: checkpoint.id, manifestFilePath }
}
