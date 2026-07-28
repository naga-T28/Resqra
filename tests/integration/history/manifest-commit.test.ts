import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  commitManifest,
  getManifestFilePath,
  readManifest,
  type CheckpointMetadata
} from '../../../src/main/history/manifest'
import { loadObject } from '../../../src/main/history/object-store'

function buildCheckpoint(overrides: Partial<CheckpointMetadata> = {}): CheckpointMetadata {
  return {
    id: 'checkpoint-integration-001',
    projectId: 'project-001',
    parentCheckpointId: null,
    type: 'manual',
    title: '統合テスト用チェックポイント',
    description: '',
    taskId: 'TASK-035',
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

async function exists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath)
    return true
  } catch {
    return false
  }
}

describe('commitManifest（manifest原子的コミットの統合テスト）', () => {
  let workDir: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-manifest-commit-test-'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: manifest生成後、最終ファイルと隣接する.sha256ファイルの両方が作成される', async () => {
    const checkpoint = buildCheckpoint()

    const result = await commitManifest(workDir, {
      checkpoint,
      files: [
        {
          relativePath: 'docs/README.md',
          content: '# 概要',
          mimeType: 'text/markdown',
          storageMode: 'full'
        }
      ]
    })

    expect(result.manifestFilePath).toBe(getManifestFilePath(workDir, checkpoint.id))
    expect(await exists(result.manifestFilePath)).toBe(true)
    expect(await exists(result.manifestHashFilePath)).toBe(true)
    const hashFileContent = await readFile(result.manifestHashFilePath, 'utf-8')
    expect(hashFileContent).toBe(result.manifestHash)
  })

  it('正常系: manifestの対象ファイルのcontentHashが、オブジェクトストアに実在するオブジェクトを指している', async () => {
    const result = await commitManifest(workDir, {
      checkpoint: buildCheckpoint(),
      files: [
        {
          relativePath: 'notes.md',
          content: '実際の本文内容',
          mimeType: 'text/markdown',
          storageMode: 'full'
        }
      ]
    })

    const [fileEntry] = result.manifest.files
    const storedContent = await loadObject(workDir, fileEntry.contentHash)
    expect(storedContent.toString('utf-8')).toBe('実際の本文内容')
  })

  it('正常系: readManifestで読み込んだ内容がcommitManifestの返り値と一致する', async () => {
    const result = await commitManifest(workDir, {
      checkpoint: buildCheckpoint(),
      files: [
        { relativePath: 'a.md', content: 'A', mimeType: 'text/markdown', storageMode: 'full' }
      ]
    })

    const reloaded = await readManifest(result.manifestFilePath)

    expect(reloaded).toEqual(result.manifest)
  })

  it('異常系: parentCheckpointIdがnullの場合も正しく保存・復元される（境界値）', async () => {
    const checkpoint = buildCheckpoint({ parentCheckpointId: null })

    const result = await commitManifest(workDir, { checkpoint, files: [] })
    const reloaded = await readManifest(result.manifestFilePath)

    expect(reloaded.checkpoint.parentCheckpointId).toBeNull()
  })
})
