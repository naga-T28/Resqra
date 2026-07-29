import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'
import { createCheckpoint } from '../../../src/main/history/create-checkpoint'
import {
  getObjectsDirPath,
  getObjectRelativeStoragePath
} from '../../../src/main/history/object-store'
import { getManifestFilePath, readManifest } from '../../../src/main/history/manifest'
import {
  createRestoreJournal,
  transitionRestoreJournal,
  writeRestoreJournal,
  readRestoreJournal
} from '../../../src/main/history/restore-journal'
import {
  findIncompleteRestoreOperations,
  rollbackIncompleteRestoreOperation,
  retryIncompleteRestoreOperation
} from '../../../src/main/history/restore-recovery'

async function createCheckpointForCurrentContent(
  rootPath: string,
  db: HistoryDb,
  title: string
): Promise<string> {
  const result = await createCheckpoint(rootPath, db, {
    projectId: 'project-001',
    title,
    description: '',
    type: 'manual',
    taskId: null,
    researchSessionId: null,
    createdBy: 'user',
    changedRelativePaths: ['note.md']
  })
  if (!result.ok) {
    throw new Error(`setup failed: ${result.reason}`)
  }
  return result.checkpointId
}

/** テスト用に、`applying`状態で止まったjournalを人為的に作成しディスクへ永続化する。 */
async function buildStuckApplyingJournal(
  rootPath: string,
  operationId: string,
  beforeRestoreCheckpointId: string,
  sourceCheckpointId: string
) {
  const preparing = createRestoreJournal({
    operationId,
    targetRelativePaths: ['note.md'],
    beforeRestoreCheckpointId,
    sourceCheckpointId
  })
  const readyResult = transitionRestoreJournal(preparing, 'ready')
  if (!readyResult.ok) throw new Error('unexpected')
  const applyingResult = transitionRestoreJournal(readyResult.journal, 'applying')
  if (!applyingResult.ok) throw new Error('unexpected')
  await writeRestoreJournal(rootPath, applyingResult.journal)
  return applyingResult.journal
}

describe('復元未完了ジャーナルの起動時検出・ロールバック・再試行（TASK-063）', () => {
  let rootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    rootPath = await mkdtemp(path.join(tmpdir(), 'resqra-restore-recovery-test-'))
    db = openHistoryDb(rootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(rootPath, { recursive: true, force: true })
  })

  it('異常系（境界値）: 未完了ジャーナルが存在しない場合は空配列を返す', async () => {
    const operations = await findIncompleteRestoreOperations(rootPath)
    expect(operations).toEqual([])
  })

  it('正常系: applying状態のjournalを検出し、ロールバックで退避チェックポイントの内容に戻る', async () => {
    await writeFile(path.join(rootPath, 'note.md'), '元の内容', 'utf-8')
    const sourceCheckpointId = await createCheckpointForCurrentContent(rootPath, db, '復元元')

    await writeFile(path.join(rootPath, 'note.md'), '復元直前の内容', 'utf-8')
    const beforeRestoreCheckpointId = await createCheckpointForCurrentContent(
      rootPath,
      db,
      '復元前の退避'
    )

    // 復元適用中にクラッシュしたことを模して、本番ファイルを中途半端な内容のまま残す
    await writeFile(path.join(rootPath, 'note.md'), 'クラッシュ時点の内容', 'utf-8')
    const journal = await buildStuckApplyingJournal(
      rootPath,
      'op-crash-001',
      beforeRestoreCheckpointId,
      sourceCheckpointId
    )

    const operations = await findIncompleteRestoreOperations(rootPath)
    expect(operations).toEqual([
      {
        operationId: journal.operationId,
        status: 'applying',
        targetRelativePaths: ['note.md'],
        integrityStatus: 'valid'
      }
    ])

    const result = await rollbackIncompleteRestoreOperation(rootPath, journal.operationId)
    expect(result.status).toBe('rolled_back')

    const content = await readFile(path.join(rootPath, 'note.md'), 'utf-8')
    expect(content).toBe('復元直前の内容')

    const persistedOriginalJournal = await readRestoreJournal(rootPath, journal.operationId)
    expect(persistedOriginalJournal.status).toBe('rolled_back')
  })

  it('正常系: 復元元manifestの整合性がvalidな場合、再試行で復元が完了する', async () => {
    await writeFile(path.join(rootPath, 'note.md'), '再試行後に反映されるべき内容', 'utf-8')
    const sourceCheckpointId = await createCheckpointForCurrentContent(rootPath, db, '復元元')

    await writeFile(path.join(rootPath, 'note.md'), '復元前の内容', 'utf-8')
    const beforeRestoreCheckpointId = await createCheckpointForCurrentContent(
      rootPath,
      db,
      '復元前の退避'
    )

    await writeFile(path.join(rootPath, 'note.md'), 'クラッシュ時点の内容', 'utf-8')
    const journal = await buildStuckApplyingJournal(
      rootPath,
      'op-crash-002',
      beforeRestoreCheckpointId,
      sourceCheckpointId
    )

    const result = await retryIncompleteRestoreOperation(rootPath, journal.operationId)
    expect(result.status).toBe('completed')

    const content = await readFile(path.join(rootPath, 'note.md'), 'utf-8')
    expect(content).toBe('再試行後に反映されるべき内容')
  })

  it('異常系: 復元元manifestのハッシュ検証に失敗している場合、再試行の選択肢が無効化され実行しても拒否される', async () => {
    await writeFile(path.join(rootPath, 'note.md'), '元の内容', 'utf-8')
    const sourceCheckpointId = await createCheckpointForCurrentContent(rootPath, db, '復元元')

    await writeFile(path.join(rootPath, 'note.md'), '復元前の内容', 'utf-8')
    const beforeRestoreCheckpointId = await createCheckpointForCurrentContent(
      rootPath,
      db,
      '復元前の退避'
    )

    // 復元元チェックポイントのmanifestが参照するオブジェクトを削除し、missing_objectsにする
    // （`verifyManifestIntegrity`はオブジェクトの実在確認のみを行うため、`hash_mismatch`は
    // manifest.json自体の`.sha256`不一致を表す別のケースであり、ここでは再現しない）
    const manifest = await readManifest(getManifestFilePath(rootPath, sourceCheckpointId))
    const targetFile = manifest.files.find((file) => file.relativePath === 'note.md')
    if (!targetFile) throw new Error('unexpected: manifest missing note.md')
    const missingObjectPath = path.join(
      getObjectsDirPath(rootPath),
      getObjectRelativeStoragePath(targetFile.contentHash)
    )
    await rm(missingObjectPath)

    await writeFile(path.join(rootPath, 'note.md'), 'クラッシュ時点の内容', 'utf-8')
    const journal = await buildStuckApplyingJournal(
      rootPath,
      'op-crash-003',
      beforeRestoreCheckpointId,
      sourceCheckpointId
    )

    const operations = await findIncompleteRestoreOperations(rootPath)
    expect(operations[0]?.integrityStatus).toBe('missing_objects')

    await expect(retryIncompleteRestoreOperation(rootPath, journal.operationId)).rejects.toThrow()

    // 再試行が拒否されているため、本番ファイルの内容は変化しない
    const content = await readFile(path.join(rootPath, 'note.md'), 'utf-8')
    expect(content).toBe('クラッシュ時点の内容')
  })
})
