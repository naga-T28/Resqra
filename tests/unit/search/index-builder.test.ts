import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildSearchIndex } from '../../../src/main/search/index-builder'

describe('buildSearchIndex（TASK-048の単体テスト）', () => {
  let workDir: string
  let projectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-index-builder-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: Front Matter付きMarkdownファイルから見出し・TASK ID・タグ・日付を抽出する', async () => {
    const content = [
      '---',
      'id: TASK-005',
      'title: サンプルタスク',
      'status: backlog',
      'tags: [experiment, lighting]',
      'created: 2026-07-20',
      '---',
      '',
      '# TASK-005 サンプルタスク',
      '',
      '## 目的',
      '',
      '本文の全文検索対象になるテキスト。'
    ].join('\n')
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'tasks', 'TASK-005-sample.md'), content, 'utf-8')

    const index = await buildSearchIndex(projectRootPath)

    expect(index).toHaveLength(1)
    expect(index[0]).toEqual({
      relativePath: 'tasks/TASK-005-sample.md',
      fileName: 'TASK-005-sample.md',
      headings: ['TASK-005 サンプルタスク', '目的'],
      taskId: 'TASK-005',
      tags: ['experiment', 'lighting'],
      date: '2026-07-20',
      content
    })
  })

  it('正常系: Front MatterがないMarkdownファイルも、ファイル名からTASK IDを推定しつつエラーにならない', async () => {
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    await writeFile(
      path.join(projectRootPath, 'tasks', 'TASK-006-no-front-matter.md'),
      '# タイトルのみ',
      'utf-8'
    )

    const index = await buildSearchIndex(projectRootPath)

    expect(index).toEqual([
      {
        relativePath: 'tasks/TASK-006-no-front-matter.md',
        fileName: 'TASK-006-no-front-matter.md',
        headings: ['タイトルのみ'],
        taskId: 'TASK-006',
        tags: [],
        date: null,
        content: '# タイトルのみ'
      }
    ])
  })

  it('正常系: 非Markdownファイルはファイル名のみが対象になり、本文は読み込まれない', async () => {
    await writeFile(path.join(projectRootPath, 'data.json'), '{"value":1}', 'utf-8')

    const index = await buildSearchIndex(projectRootPath)

    expect(index).toEqual([
      {
        relativePath: 'data.json',
        fileName: 'data.json',
        headings: [],
        taskId: null,
        tags: [],
        date: null,
        content: ''
      }
    ])
  })

  it('異常系: node_modules等の既定除外パス配下のファイルはインデックスに含まれない', async () => {
    await mkdir(path.join(projectRootPath, 'node_modules', 'some-package'), { recursive: true })
    await writeFile(
      path.join(projectRootPath, 'node_modules', 'some-package', 'index.js'),
      'module.exports = {}',
      'utf-8'
    )
    await mkdir(path.join(projectRootPath, '.git'), { recursive: true })
    await writeFile(path.join(projectRootPath, '.git', 'HEAD'), 'ref: refs/heads/main', 'utf-8')

    const index = await buildSearchIndex(projectRootPath)

    expect(index).toEqual([])
  })

  it('境界値: 空のプロジェクトディレクトリは空配列を返す', async () => {
    const index = await buildSearchIndex(projectRootPath)

    expect(index).toEqual([])
  })

  it('正常系: excludedPathsに一致するファイルはインデックスに含まれない（TASK-070）', async () => {
    await mkdir(path.join(projectRootPath, 'archive'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'archive', 'old-note.md'), '# 旧メモ', 'utf-8')
    await writeFile(path.join(projectRootPath, 'current-note.md'), '# 現行メモ', 'utf-8')

    const index = await buildSearchIndex(projectRootPath, ['archive/**'])

    expect(index).toEqual([
      {
        relativePath: 'current-note.md',
        fileName: 'current-note.md',
        headings: ['現行メモ'],
        taskId: null,
        tags: [],
        date: null,
        content: '# 現行メモ'
      }
    ])
  })

  it('異常系: excludedPathsを指定しない場合は既存の動作（全ファイル対象）が変化しない', async () => {
    await mkdir(path.join(projectRootPath, 'archive'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'archive', 'old-note.md'), '# 旧メモ', 'utf-8')

    const index = await buildSearchIndex(projectRootPath)

    expect(index).toHaveLength(1)
    expect(index[0].relativePath).toBe('archive/old-note.md')
  })
})
