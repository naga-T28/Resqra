import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listDirectory } from '../../../src/main/fs/tree'

describe('listDirectory（ファイルツリーの遅延読み込み統合テスト）', () => {
  let workDir: string
  let projectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-tree-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: ルート直下のファイル・フォルダ一覧を取得できる（フォルダ優先・名前順）', async () => {
    await writeFile(path.join(projectRootPath, 'b.md'), 'b', 'utf-8')
    await writeFile(path.join(projectRootPath, 'a.md'), 'a', 'utf-8')
    await mkdir(path.join(projectRootPath, 'docs'), { recursive: true })

    const result = await listDirectory(projectRootPath, '')

    expect(result).toEqual({
      ok: true,
      entries: [
        { name: 'docs', relativePath: 'docs', type: 'directory' },
        { name: 'a.md', relativePath: 'a.md', type: 'file' },
        { name: 'b.md', relativePath: 'b.md', type: 'file' }
      ]
    })
  })

  it('正常系: フォルダを展開すると、その配下の子要素だけを取得できる', async () => {
    await mkdir(path.join(projectRootPath, 'docs'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'docs', 'requirements.md'), 'x', 'utf-8')

    const result = await listDirectory(projectRootPath, 'docs')

    expect(result).toEqual({
      ok: true,
      entries: [{ name: 'requirements.md', relativePath: 'docs/requirements.md', type: 'file' }]
    })
  })

  it('正常系: node_modules配下の中身はツリーに表示されない', async () => {
    await mkdir(path.join(projectRootPath, 'node_modules', 'some-package'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'README.md'), 'readme', 'utf-8')

    const result = await listDirectory(projectRootPath, '')

    expect(result).toEqual({
      ok: true,
      entries: [{ name: 'README.md', relativePath: 'README.md', type: 'file' }]
    })
  })

  it('正常系: .gitはルート一覧から既定で除外される', async () => {
    await mkdir(path.join(projectRootPath, '.git'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'PROGRESS.md'), 'progress', 'utf-8')

    const result = await listDirectory(projectRootPath, '')

    expect(result).toEqual({
      ok: true,
      entries: [{ name: 'PROGRESS.md', relativePath: 'PROGRESS.md', type: 'file' }]
    })
  })

  it('正常系: .researchflow/history配下は除外されるが、.researchflow自体・他ファイルは表示される', async () => {
    await mkdir(path.join(projectRootPath, '.researchflow', 'history'), { recursive: true })
    await writeFile(path.join(projectRootPath, '.researchflow', 'config.json'), '{}', 'utf-8')

    const rootResult = await listDirectory(projectRootPath, '')
    expect(rootResult).toEqual({
      ok: true,
      entries: [{ name: '.researchflow', relativePath: '.researchflow', type: 'directory' }]
    })

    const configDirResult = await listDirectory(projectRootPath, '.researchflow')
    expect(configDirResult).toEqual({
      ok: true,
      entries: [{ name: 'config.json', relativePath: '.researchflow/config.json', type: 'file' }]
    })
  })

  it('正常系: 別プロジェクト（別rootPath）のツリー取得は互いに独立している（切替相当の確認）', async () => {
    const projectA = path.join(workDir, 'project-a')
    const projectB = path.join(workDir, 'project-b')
    await mkdir(projectA, { recursive: true })
    await mkdir(projectB, { recursive: true })
    await writeFile(path.join(projectA, 'only-in-a.md'), 'a', 'utf-8')
    await writeFile(path.join(projectB, 'only-in-b.md'), 'b', 'utf-8')

    const resultA = await listDirectory(projectA, '')
    const resultB = await listDirectory(projectB, '')

    expect(resultA).toEqual({
      ok: true,
      entries: [{ name: 'only-in-a.md', relativePath: 'only-in-a.md', type: 'file' }]
    })
    expect(resultB).toEqual({
      ok: true,
      entries: [{ name: 'only-in-b.md', relativePath: 'only-in-b.md', type: 'file' }]
    })
  })

  it('異常系: パストラバーサルを含むrelativePathは拒否される', async () => {
    const result = await listDirectory(projectRootPath, '../outside')

    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
  })

  it('異常系: 存在しないディレクトリを指定するとNOT_FOUNDが返る', async () => {
    const result = await listDirectory(projectRootPath, 'does-not-exist')

    expect(result).toEqual({ ok: false, reason: 'NOT_FOUND' })
  })

  it('異常系: ファイルパスを指定するとNOT_A_DIRECTORYが返る', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), 'content', 'utf-8')

    const result = await listDirectory(projectRootPath, 'note.md')

    expect(result).toEqual({ ok: false, reason: 'NOT_A_DIRECTORY' })
  })
})
