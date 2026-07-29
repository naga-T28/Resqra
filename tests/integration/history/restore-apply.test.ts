import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyRestore } from '../../../src/main/history/restore-apply'
import {
  saveObject,
  getObjectsDirPath,
  getObjectRelativeStoragePath
} from '../../../src/main/history/object-store'
import {
  createRestoreJournal,
  transitionRestoreJournal,
  readRestoreJournal,
  type RestoreJournal
} from '../../../src/main/history/restore-journal'
import type { CheckpointManifest, ManifestFileEntry } from '../../../src/main/history/manifest'

function buildManifest(files: readonly ManifestFileEntry[]): CheckpointManifest {
  return {
    formatVersion: 1,
    checkpoint: {
      id: 'cp-restore-source',
      projectId: 'project-001',
      parentCheckpointId: null,
      type: 'manual',
      title: 'restore source',
      description: '',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      createdAt: new Date().toISOString(),
      fileCount: files.length,
      addedLines: 0,
      deletedLines: 0,
      isMilestone: false
    },
    files
  }
}

function buildReadyJournal(
  operationId: string,
  targetRelativePaths: readonly string[]
): RestoreJournal {
  const preparingJournal = createRestoreJournal({ operationId, targetRelativePaths })
  const readyResult = transitionRestoreJournal(preparingJournal, 'ready')
  if (!readyResult.ok) {
    throw new Error('unexpected: preparing -> ready transition should always be allowed')
  }
  return readyResult.journal
}

describe('applyRestore（復元適用の統合テスト、TASK-060）', () => {
  let projectRootPath: string

  beforeEach(async () => {
    projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-restore-apply-test-'))
  })

  afterEach(async () => {
    await rm(projectRootPath, { recursive: true, force: true })
  })

  it('正常系: 複数ファイルがステージング展開→検証→原子的置換され、journalがcompletedになる', async () => {
    const hash1 = await saveObject(projectRootPath, '復元後の内容1')
    const hash2 = await saveObject(projectRootPath, '復元後の内容2')

    await writeFile(path.join(projectRootPath, 'note1.md'), '編集後の内容1', 'utf-8')
    await writeFile(path.join(projectRootPath, 'note2.md'), '編集後の内容2', 'utf-8')

    const manifest = buildManifest([
      {
        relativePath: 'note1.md',
        contentHash: hash1,
        fileSize: 100,
        mimeType: 'text/plain',
        storageMode: 'full'
      },
      {
        relativePath: 'note2.md',
        contentHash: hash2,
        fileSize: 100,
        mimeType: 'text/plain',
        storageMode: 'full'
      }
    ])
    const readyJournal = buildReadyJournal('op-001', ['note1.md', 'note2.md'])

    const result = await applyRestore(projectRootPath, readyJournal, manifest)

    expect(result.journal.status).toBe('completed')
    expect(result.files).toEqual([
      { relativePath: 'note1.md', applied: true },
      { relativePath: 'note2.md', applied: true }
    ])
    expect(await readFile(path.join(projectRootPath, 'note1.md'), 'utf-8')).toBe('復元後の内容1')
    expect(await readFile(path.join(projectRootPath, 'note2.md'), 'utf-8')).toBe('復元後の内容2')
  })

  it('異常系: 複数ファイルのうち1件でもハッシュ不一致があれば、いずれのファイルも本番パスへ反映されずjournalがfailedになる（2026-07-28修正: 全件検証後の二段階適用）', async () => {
    const hashOk = await saveObject(projectRootPath, '正常な復元内容')
    const hashCorrupted = await saveObject(projectRootPath, '元の内容')

    // オブジェクトストア内の実体を直接改ざんし、manifestが記録するハッシュと不一致にする
    const corruptedObjectPath = path.join(
      getObjectsDirPath(projectRootPath),
      getObjectRelativeStoragePath(hashCorrupted)
    )
    await writeFile(corruptedObjectPath, gzipSync(Buffer.from('改ざんされた内容', 'utf-8')))

    await writeFile(path.join(projectRootPath, 'ok.md'), '編集後の内容', 'utf-8')
    await writeFile(path.join(projectRootPath, 'corrupted.md'), '変更されないはずの内容', 'utf-8')

    const manifest = buildManifest([
      {
        relativePath: 'ok.md',
        contentHash: hashOk,
        fileSize: 100,
        mimeType: 'text/plain',
        storageMode: 'full'
      },
      {
        relativePath: 'corrupted.md',
        contentHash: hashCorrupted,
        fileSize: 100,
        mimeType: 'text/plain',
        storageMode: 'full'
      }
    ])
    const readyJournal = buildReadyJournal('op-002', ['ok.md', 'corrupted.md'])

    const result = await applyRestore(projectRootPath, readyJournal, manifest)

    expect(result.journal.status).toBe('failed')
    // ok.mdは検証自体には成功するが、corrupted.mdの検証失敗により
    // 「全件検証してから適用する」設計のとおり、どちらも本番パスへ反映されない
    expect(result.files).toEqual([
      { relativePath: 'ok.md', applied: false },
      { relativePath: 'corrupted.md', applied: false, reason: 'HASH_MISMATCH' }
    ])
    expect(await readFile(path.join(projectRootPath, 'ok.md'), 'utf-8')).toBe('編集後の内容')
    expect(await readFile(path.join(projectRootPath, 'corrupted.md'), 'utf-8')).toBe(
      '変更されないはずの内容'
    )
  })

  it('異常系: 対象パスがmanifestに存在しない場合はNOT_IN_MANIFESTで失敗する', async () => {
    const manifest = buildManifest([])
    const readyJournal = buildReadyJournal('op-003', ['missing.md'])

    const result = await applyRestore(projectRootPath, readyJournal, manifest)

    expect(result.journal.status).toBe('failed')
    expect(result.files).toEqual([
      { relativePath: 'missing.md', applied: false, reason: 'NOT_IN_MANIFEST' }
    ])
  })

  it('正常系: 適用完了後、返り値のjournalとディスク上に永続化されたjournalの内容が一致する（2026-07-28修正: ファイル適用ごとの原子的永続化）', async () => {
    const hash = await saveObject(projectRootPath, '復元後の内容')
    await writeFile(path.join(projectRootPath, 'note.md'), '編集後の内容', 'utf-8')

    const manifest = buildManifest([
      {
        relativePath: 'note.md',
        contentHash: hash,
        fileSize: 100,
        mimeType: 'text/plain',
        storageMode: 'full'
      }
    ])
    const readyJournal = buildReadyJournal('op-004', ['note.md'])

    const result = await applyRestore(projectRootPath, readyJournal, manifest)
    const persisted = await readRestoreJournal(projectRootPath, 'op-004')

    expect(result.journal.status).toBe('completed')
    expect(persisted).toEqual(result.journal)
    expect(persisted.files).toEqual([{ relativePath: 'note.md', applied: true, stagingPath: null }])
  })

  it('正常系: 検証失敗時も、ディスク上のjournalがfailedとして永続化される', async () => {
    const manifest = buildManifest([])
    const readyJournal = buildReadyJournal('op-005', ['missing.md'])

    await applyRestore(projectRootPath, readyJournal, manifest)
    const persisted = await readRestoreJournal(projectRootPath, 'op-005')

    expect(persisted.status).toBe('failed')
  })
})
