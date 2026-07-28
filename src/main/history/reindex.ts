import { readdir } from 'node:fs/promises'
import path from 'node:path'
import type { HistoryDb } from '../db/history-db'
import { getManifestsDirPath } from './manifest'
import { getObjectRelativeStoragePath } from './object-store'
import { verifyManifestIntegrity, type ManifestIntegrityResult } from './integrity-check'

export interface ReindexResult {
  readonly restoredCheckpointCount: number
  /** 参照オブジェクトが欠損しているため「閲覧のみ許可」とすべきチェックポイントID一覧。 */
  readonly degradedCheckpointIds: readonly string[]
  /** ハッシュ不一致（改ざん・破損）のため復元されなかったmanifestの（ファイル名由来の）ID一覧。 */
  readonly rejectedManifestIds: readonly string[]
}

async function listManifestFilePaths(rootPath: string): Promise<string[]> {
  const manifestsDirPath = getManifestsDirPath(rootPath)
  let entries: string[]
  try {
    entries = await readdir(manifestsDirPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }
    throw error
  }
  return entries
    .filter((name) => name.endsWith('.json'))
    .map((name) => path.join(manifestsDirPath, name))
}

/**
 * design.md 4.3節・requirements.md 15.8節のSQLite再索引。`.researchflow/history/manifests/`
 * 配下の全manifestをTASK-040の`verifyManifestIntegrity`で検証し、`checkpoints`/
 * `checkpoint_files`/`file_objects`を全削除→再構築する。ハッシュ不一致のmanifestは
 * 内容を信用できないため復元対象から除外する。manifest自体には各ファイルの変更種別
 * （追加/更新等）が保存されていないため、`checkpoint_files.change_type`は再構築時に
 * 判別できず`'unknown'`で埋める（TASK-035時点からのmanifestスキーマの既知の制約）。
 */
export async function reindexHistoryDb(rootPath: string, db: HistoryDb): Promise<ReindexResult> {
  const manifestFilePaths = await listManifestFilePaths(rootPath)
  const results: ManifestIntegrityResult[] = []
  for (const manifestFilePath of manifestFilePaths) {
    results.push(await verifyManifestIntegrity(rootPath, manifestFilePath))
  }

  const degradedCheckpointIds: string[] = []
  const rejectedManifestIds: string[] = []

  const applyReindex = db.transaction((verifiedResults: readonly ManifestIntegrityResult[]) => {
    db.exec('DELETE FROM checkpoint_files')
    db.exec('DELETE FROM file_objects')
    db.exec('DELETE FROM checkpoints')

    const insertCheckpoint = db.prepare(
      `INSERT INTO checkpoints
        (id, project_id, parent_checkpoint_id, type, title, description, task_id,
         research_session_id, created_by, created_at, file_count, added_lines,
         deleted_lines, is_milestone)
       VALUES (@id, @projectId, @parentCheckpointId, @type, @title, @description, @taskId,
         @researchSessionId, @createdBy, @createdAt, @fileCount, @addedLines,
         @deletedLines, @isMilestone)`
    )
    const insertFile = db.prepare(
      `INSERT INTO checkpoint_files
        (checkpoint_id, file_path, content_hash, change_type, previous_path, file_size,
         mime_type, storage_mode)
       VALUES (@checkpointId, @filePath, @contentHash, 'unknown', NULL, @fileSize,
         @mimeType, @storageMode)`
    )
    const insertObject = db.prepare(
      `INSERT OR IGNORE INTO file_objects
        (content_hash, storage_path, size, compression, created_at, integrity_status)
       VALUES (@contentHash, @storagePath, @size, 'gzip', @createdAt, 'ok')`
    )

    for (const result of verifiedResults) {
      if (result.status === 'hash_mismatch' || !result.manifest) {
        rejectedManifestIds.push(result.checkpointId)
        continue
      }
      if (result.status === 'missing_objects') {
        degradedCheckpointIds.push(result.checkpointId)
      }

      const { checkpoint, files } = result.manifest
      insertCheckpoint.run({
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

      for (const file of files) {
        insertFile.run({
          checkpointId: checkpoint.id,
          filePath: file.relativePath,
          contentHash: file.contentHash,
          fileSize: file.fileSize,
          mimeType: file.mimeType,
          storageMode: file.storageMode
        })

        if (!result.missingContentHashes.includes(file.contentHash)) {
          insertObject.run({
            contentHash: file.contentHash,
            storagePath: getObjectRelativeStoragePath(file.contentHash),
            size: file.fileSize,
            createdAt: checkpoint.createdAt
          })
        }
      }
    }
  })
  applyReindex(results)

  return {
    restoredCheckpointCount: results.length - rejectedManifestIds.length,
    degradedCheckpointIds,
    rejectedManifestIds
  }
}
