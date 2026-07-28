import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileContent, writeFileContent } from '../../../src/main/fs/file-content'

describe('readFileContent/writeFileContent（Markdown基本編集の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-file-content-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 既存ファイルの内容を読み込める', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), '# hello', 'utf-8')

    const result = await readFileContent(projectRootPath, 'note.md')

    expect(result).toEqual({ ok: true, content: '# hello' })
  })

  it('正常系: 書き込んだ内容をそのまま読み込める（往復確認）', async () => {
    const writeResult = await writeFileContent(projectRootPath, 'note.md', '# updated')
    expect(writeResult).toEqual({ ok: true })

    const readResult = await readFileContent(projectRootPath, 'note.md')
    expect(readResult).toEqual({ ok: true, content: '# updated' })
  })

  it('正常系: 存在しないファイルへの書き込みは新規作成になる', async () => {
    const result = await writeFileContent(projectRootPath, 'new-note.md', 'new content')

    expect(result).toEqual({ ok: true })
    const onDisk = await readFile(path.join(projectRootPath, 'new-note.md'), 'utf-8')
    expect(onDisk).toBe('new content')
  })

  it('異常系: パストラバーサルを含むrelativePathの読み込みは拒否される', async () => {
    const result = await readFileContent(projectRootPath, '../outside.md')

    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
  })

  it('異常系: パストラバーサルを含むrelativePathへの書き込みは拒否され、ファイルも作成されない', async () => {
    const outsidePath = path.join(workDir, 'outside.md')

    const result = await writeFileContent(projectRootPath, '../outside.md', 'malicious')

    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
    await expect(readFile(outsidePath, 'utf-8')).rejects.toThrow()
  })

  it('異常系: 存在しないファイルを読み込むとNOT_FOUNDが返る', async () => {
    const result = await readFileContent(projectRootPath, 'does-not-exist.md')

    expect(result).toEqual({ ok: false, reason: 'NOT_FOUND' })
  })

  it('異常系: ディレクトリパスを読み込むとNOT_A_FILEが返る', async () => {
    await mkdir(path.join(projectRootPath, 'docs'), { recursive: true })

    const result = await readFileContent(projectRootPath, 'docs')

    expect(result).toEqual({ ok: false, reason: 'NOT_A_FILE' })
  })

  it('異常系: 親ディレクトリが存在しないパスへの書き込みはPARENT_NOT_FOUNDが返る', async () => {
    const result = await writeFileContent(projectRootPath, 'missing-dir/note.md', 'content')

    expect(result).toEqual({ ok: false, reason: 'PARENT_NOT_FOUND' })
  })
})
