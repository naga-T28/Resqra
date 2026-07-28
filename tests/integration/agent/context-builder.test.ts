import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buildContextFileList,
  isPathOutsideProjectRoot
} from '../../../src/main/agent/context-builder'

describe('buildContextFileList（TASK-045の統合テスト）', () => {
  it('正常系: 除外指定分を取り除き、追加パスを合流させる', () => {
    const result = buildContextFileList({
      candidates: ['AGENTS.md', 'PROGRESS.md', 'ROADMAP.md'],
      excludedPaths: ['ROADMAP.md'],
      additionalPaths: ['docs/notes.md']
    })

    expect(result).toEqual(['AGENTS.md', 'PROGRESS.md', 'docs/notes.md'])
  })

  it('異常系: 追加パスが既存候補と重複する場合は重複させない', () => {
    const result = buildContextFileList({
      candidates: ['AGENTS.md'],
      excludedPaths: [],
      additionalPaths: ['AGENTS.md']
    })

    expect(result).toEqual(['AGENTS.md'])
  })

  it('境界値: 候補・除外・追加のいずれも空の場合は空配列を返す', () => {
    const result = buildContextFileList({ candidates: [], excludedPaths: [], additionalPaths: [] })

    expect(result).toEqual([])
  })
})

describe('isPathOutsideProjectRoot（TASK-045の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-context-builder-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: プロジェクトルート配下の相対パスはfalseを返す', async () => {
    const result = await isPathOutsideProjectRoot(projectRootPath, 'docs/notes.md')

    expect(result).toBe(false)
  })

  it('異常系: プロジェクトルート外の絶対パスはtrueを返す', async () => {
    const result = await isPathOutsideProjectRoot(projectRootPath, '/etc/passwd')

    expect(result).toBe(true)
  })

  it('異常系: ".."によるパストラバーサルはtrueを返す', async () => {
    const result = await isPathOutsideProjectRoot(projectRootPath, '../../etc/passwd')

    expect(result).toBe(true)
  })
})
