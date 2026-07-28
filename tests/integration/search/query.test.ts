import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runSearchQuery } from '../../../src/main/ipc/search'
import { createConfigStore, EMPTY_PROJECT_CONFIG } from '../../../src/main/project/config-store'

describe('runSearchQuery（検索実行ロジックの統合テスト、TASK-057）', () => {
  let rootPath: string

  beforeEach(async () => {
    rootPath = await mkdtemp(path.join(tmpdir(), 'resqra-search-query-test-'))
    await mkdir(path.join(rootPath, 'tasks'), { recursive: true })
    await writeFile(
      path.join(rootPath, 'tasks', 'TASK-003-baseline.md'),
      '---\nid: TASK-003\ntitle: ベースライン設計\ntags:\n  - nlp\n---\n\n## 概要\n\nベースラインモデルの実装方針を検討する。',
      'utf-8'
    )
    await writeFile(
      path.join(rootPath, 'note.md'),
      '# メモ\n\n光スペクトルに関する予備実験の記録。',
      'utf-8'
    )
  })

  afterEach(async () => {
    await rm(rootPath, { recursive: true, force: true })
  })

  it('正常系: 本文に含まれるキーワードで検索すると該当ファイルが返る', async () => {
    const results = await runSearchQuery(rootPath, '光スペクトル')

    expect(results.map((result) => result.relativePath)).toEqual(['note.md'])
    expect(results[0]?.excerpt).toContain('光スペクトル')
  })

  it('正常系: TASK IDで検索すると該当するTASKファイルが返る（大文字小文字を区別しない）', async () => {
    const results = await runSearchQuery(rootPath, 'task-003')

    expect(results.map((result) => result.relativePath)).toEqual(['tasks/TASK-003-baseline.md'])
  })

  it('正常系: タグで検索すると該当するファイルが返る', async () => {
    const results = await runSearchQuery(rootPath, 'nlp')

    expect(results.map((result) => result.relativePath)).toEqual(['tasks/TASK-003-baseline.md'])
  })

  it('異常系: 一致するファイルが存在しないキーワードでは結果0件になりエラーにならない', async () => {
    const results = await runSearchQuery(rootPath, '一致しないはずのキーワードxyz')

    expect(results).toEqual([])
  })

  it('正常系: config.jsonのexcludedPathsに一致するファイルは検索結果から除外される（TASK-070）', async () => {
    await writeFile(
      path.join(rootPath, 'note.md'),
      '# メモ\n\n光スペクトルに関する予備実験の記録。',
      'utf-8'
    )
    await mkdir(path.join(rootPath, 'archive'), { recursive: true })
    await writeFile(
      path.join(rootPath, 'archive', 'old-note.md'),
      '# 旧メモ\n\n光スペクトルに関する旧記録。',
      'utf-8'
    )
    await createConfigStore(rootPath).writeConfig({
      ...EMPTY_PROJECT_CONFIG,
      excludedPaths: ['archive/**']
    })

    const results = await runSearchQuery(rootPath, '光スペクトル')

    expect(results.map((result) => result.relativePath)).toEqual(['note.md'])
  })

  it('異常系: excludedPaths未設定（config.json不在）でも既存の検索結果が変化しない', async () => {
    const results = await runSearchQuery(rootPath, '光スペクトル')

    expect(results.map((result) => result.relativePath)).toEqual(['note.md'])
  })
})
