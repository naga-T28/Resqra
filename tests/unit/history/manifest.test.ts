import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { commitManifest, type CheckpointMetadata } from '../../../src/main/history/manifest'

function buildCheckpoint(overrides: Partial<CheckpointMetadata> = {}): CheckpointMetadata {
  return {
    id: 'checkpoint-001',
    projectId: 'project-001',
    parentCheckpointId: null,
    type: 'manual',
    title: 'サンプルチェックポイント',
    description: '説明文',
    taskId: null,
    researchSessionId: null,
    createdBy: 'user',
    createdAt: '2026-07-27T00:00:00.000Z',
    fileCount: 0,
    addedLines: 0,
    deletedLines: 0,
    isMilestone: false,
    ...overrides
  }
}

describe('commitManifest（manifest生成・ハッシュ計算の単体テスト）', () => {
  let workDir: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-manifest-test-'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 返り値のmanifestHashが、実際に書き込まれたmanifest本体から計算したハッシュと一致する', async () => {
    const result = await commitManifest(workDir, {
      checkpoint: buildCheckpoint(),
      files: [
        {
          relativePath: 'README.md',
          content: '# README',
          mimeType: 'text/markdown',
          storageMode: 'full'
        }
      ]
    })

    const writtenContent = await readFile(result.manifestFilePath, 'utf-8')
    const recomputedHash = createHash('sha256').update(writtenContent, 'utf-8').digest('hex')

    expect(result.manifestHash).toBe(recomputedHash)
  })

  it('正常系: manifest.checkpointに渡した値がそのまま保持される', async () => {
    const checkpoint = buildCheckpoint({ title: '固有のタイトル', isMilestone: true })

    const result = await commitManifest(workDir, { checkpoint, files: [] })

    expect(result.manifest.checkpoint).toEqual(checkpoint)
    expect(result.manifest.formatVersion).toBe(1)
  })

  it('正常系: 複数ファイルを渡すと、files配列に同じ数のエントリが生成される', async () => {
    const result = await commitManifest(workDir, {
      checkpoint: buildCheckpoint(),
      files: [
        {
          relativePath: 'a.md',
          content: 'content A',
          mimeType: 'text/markdown',
          storageMode: 'full'
        },
        {
          relativePath: 'b.md',
          content: 'content B',
          mimeType: 'text/markdown',
          storageMode: 'full'
        }
      ]
    })

    expect(result.manifest.files).toHaveLength(2)
    expect(result.manifest.files.map((file) => file.relativePath)).toEqual(['a.md', 'b.md'])
  })

  it('異常系: 空のfiles配列を渡してもエラーにならず、files: []のmanifestが生成される', async () => {
    const result = await commitManifest(workDir, { checkpoint: buildCheckpoint(), files: [] })

    expect(result.manifest.files).toEqual([])
  })
})
