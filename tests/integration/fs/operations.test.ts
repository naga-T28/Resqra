import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createEntry,
  renameEntry,
  duplicateEntry,
  deleteEntry,
  revealInFileManager
} from '../../../src/main/fs/operations'

describe('ファイルツリー操作の統合テスト', () => {
  let workDir: string
  let projectRootPath: string
  // macOSでは/tmpが/private/tmp等へのシンボリックリンクのため、resolveRealPathWithinRoot
  // が返す絶対パスと比較する際はrealpath解決後の値を使う（TASK-005と同じ既知の事情）。
  let realProjectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-fs-operations-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
    realProjectRootPath = await realpath(projectRootPath)
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: ファイルを新規作成すると、実際のファイルシステムにファイルが作成される', async () => {
    const result = await createEntry(projectRootPath, 'notes.md', 'file')

    expect(result).toEqual({ ok: true })
    const content = await readFile(path.join(projectRootPath, 'notes.md'), 'utf-8')
    expect(content).toBe('')
  })

  it('正常系: フォルダを新規作成すると、実際のディレクトリが作成される', async () => {
    const result = await createEntry(projectRootPath, 'docs', 'directory')

    expect(result).toEqual({ ok: true })
    const stats = await stat(path.join(projectRootPath, 'docs'))
    expect(stats.isDirectory()).toBe(true)
  })

  it('異常系: 既に存在するパスへ作成しようとするとALREADY_EXISTSが返る', async () => {
    await writeFile(path.join(projectRootPath, 'notes.md'), 'existing', 'utf-8')

    const result = await createEntry(projectRootPath, 'notes.md', 'file')

    expect(result).toEqual({ ok: false, reason: 'ALREADY_EXISTS' })
  })

  it('正常系: ファイルの名前を変更すると、ファイルシステム上のファイル名も変更される', async () => {
    await writeFile(path.join(projectRootPath, 'old.md'), 'content', 'utf-8')

    const result = await renameEntry(projectRootPath, 'old.md', 'new.md')

    expect(result).toEqual({ ok: true })
    const content = await readFile(path.join(projectRootPath, 'new.md'), 'utf-8')
    expect(content).toBe('content')
    await expect(stat(path.join(projectRootPath, 'old.md'))).rejects.toThrow()
  })

  it('正常系: フォルダ間の移動として名前変更を使える', async () => {
    await mkdir(path.join(projectRootPath, 'src'), { recursive: true })
    await mkdir(path.join(projectRootPath, 'archive'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'src', 'a.md'), 'a', 'utf-8')

    const result = await renameEntry(projectRootPath, 'src/a.md', 'archive/a.md')

    expect(result).toEqual({ ok: true })
    const content = await readFile(path.join(projectRootPath, 'archive', 'a.md'), 'utf-8')
    expect(content).toBe('a')
  })

  it('異常系: `../`を含むパスへの移動操作を試みると、操作が拒否されエラーが返る', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), 'content', 'utf-8')

    const result = await renameEntry(projectRootPath, 'note.md', '../outside.md')

    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
    const content = await readFile(path.join(projectRootPath, 'note.md'), 'utf-8')
    expect(content).toBe('content')
  })

  it('異常系: 移動先のパスが既に存在する場合はALREADY_EXISTSが返り、上書きされない', async () => {
    await writeFile(path.join(projectRootPath, 'a.md'), 'a-content', 'utf-8')
    await writeFile(path.join(projectRootPath, 'b.md'), 'b-content', 'utf-8')

    const result = await renameEntry(projectRootPath, 'a.md', 'b.md')

    expect(result).toEqual({ ok: false, reason: 'ALREADY_EXISTS' })
    expect(await readFile(path.join(projectRootPath, 'b.md'), 'utf-8')).toBe('b-content')
  })

  it('正常系: ファイルを複製すると、衝突しない名前で新しいファイルが作成される', async () => {
    await writeFile(path.join(projectRootPath, 'notes.md'), 'original', 'utf-8')

    const result = await duplicateEntry(projectRootPath, 'notes.md')

    expect(result).toEqual({ ok: true, relativePath: 'notes copy.md' })
    const content = await readFile(path.join(projectRootPath, 'notes copy.md'), 'utf-8')
    expect(content).toBe('original')
  })

  it('正常系: フォルダを複製すると、配下のファイルごと再帰的にコピーされる', async () => {
    await mkdir(path.join(projectRootPath, 'docs'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'docs', 'a.md'), 'a', 'utf-8')

    const result = await duplicateEntry(projectRootPath, 'docs')

    expect(result).toEqual({ ok: true, relativePath: 'docs copy' })
    const content = await readFile(path.join(projectRootPath, 'docs copy', 'a.md'), 'utf-8')
    expect(content).toBe('a')
  })

  it('異常系: 存在しないパスを複製しようとするとNOT_FOUNDが返る', async () => {
    const result = await duplicateEntry(projectRootPath, 'does-not-exist.md')

    expect(result).toEqual({ ok: false, reason: 'NOT_FOUND' })
  })

  it('正常系: ファイルを削除すると、実ファイルは元の場所から消え、トラッシュ関数へ渡される', async () => {
    await writeFile(path.join(projectRootPath, 'to-delete.md'), 'content', 'utf-8')
    const trashedPaths: string[] = []
    const fakeTrashItem = async (absolutePath: string): Promise<void> => {
      trashedPaths.push(absolutePath)
    }

    const result = await deleteEntry(projectRootPath, 'to-delete.md', fakeTrashItem)

    expect(result).toEqual({ ok: true })
    expect(trashedPaths).toEqual([path.join(realProjectRootPath, 'to-delete.md')])
  })

  it('正常系: 削除されたファイルは完全消去されず、ゴミ箱相当の退避先で参照できる', async () => {
    await writeFile(path.join(projectRootPath, 'to-delete.md'), 'important content', 'utf-8')
    const trashDir = path.join(workDir, 'fake-trash')
    await mkdir(trashDir, { recursive: true })
    const simulateOsTrash = async (absolutePath: string): Promise<void> => {
      const { rename } = await import('node:fs/promises')
      await rename(absolutePath, path.join(trashDir, path.basename(absolutePath)))
    }

    const result = await deleteEntry(projectRootPath, 'to-delete.md', simulateOsTrash)

    expect(result).toEqual({ ok: true })
    await expect(stat(path.join(projectRootPath, 'to-delete.md'))).rejects.toThrow()
    const trashedContent = await readFile(path.join(trashDir, 'to-delete.md'), 'utf-8')
    expect(trashedContent).toBe('important content')
  })

  it('異常系: 存在しないファイルを削除しようとするとNOT_FOUNDが返る', async () => {
    const fakeTrashItem = async (): Promise<void> => {
      throw new Error('should not be called')
    }

    const result = await deleteEntry(projectRootPath, 'does-not-exist.md', fakeTrashItem)

    expect(result).toEqual({ ok: false, reason: 'NOT_FOUND' })
  })

  it('正常系: OS標準ファイラーで開くと、検証済みの絶対パスが渡される', async () => {
    await writeFile(path.join(projectRootPath, 'note.md'), 'content', 'utf-8')
    const revealedPaths: string[] = []

    const result = await revealInFileManager(projectRootPath, 'note.md', (absolutePath) => {
      revealedPaths.push(absolutePath)
    })

    expect(result).toEqual({ ok: true })
    expect(revealedPaths).toEqual([path.join(realProjectRootPath, 'note.md')])
  })
})
