import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveRealPathWithinRoot, resolveWithinRoot } from '../../../src/main/security/path-guard'

describe('resolveWithinRoot', () => {
  const root = '/Users/example/project'

  it('正常系: root配下の相対パスは正規化された絶対パスを返す', () => {
    const result = resolveWithinRoot(root, 'docs/notes.md')
    expect(result).toEqual({ ok: true, absolutePath: join(root, 'docs/notes.md') })
  })

  it('正常系: root自身を指すパスは許可される', () => {
    const result = resolveWithinRoot(root, '.')
    expect(result).toEqual({ ok: true, absolutePath: root })
  })

  it('異常系: ".."を含むパストラバーサルは拒否される', () => {
    const result = resolveWithinRoot(root, '../../etc/passwd')
    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
  })

  it('異常系: 絶対パスによるroot外の直接指定は拒否される', () => {
    const result = resolveWithinRoot(root, '/etc/passwd')
    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
  })
})

describe('resolveRealPathWithinRoot', () => {
  let tempRoot: string
  let outsideDir: string

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), 'path-guard-root-'))
    outsideDir = mkdtempSync(join(tmpdir(), 'path-guard-outside-'))
  })

  afterEach(() => {
    rmSync(tempRoot, { recursive: true, force: true })
    rmSync(outsideDir, { recursive: true, force: true })
  })

  it('正常系: root配下の実ファイルは許可される', async () => {
    writeFileSync(join(tempRoot, 'note.md'), 'hello')

    const result = await resolveRealPathWithinRoot(tempRoot, 'note.md')

    expect(result.ok).toBe(true)
  })

  it('正常系: root配下のまだ存在しない新規作成予定パスは許可される', async () => {
    mkdirSync(join(tempRoot, 'sub'))

    const result = await resolveRealPathWithinRoot(tempRoot, 'sub/new-file.md')

    expect(result.ok).toBe(true)
  })

  it('正常系: root内の実ファイルを指すシンボリックリンクは許可される', async () => {
    writeFileSync(join(tempRoot, 'real.md'), 'hello')
    symlinkSync(join(tempRoot, 'real.md'), join(tempRoot, 'link-to-real.md'))

    const result = await resolveRealPathWithinRoot(tempRoot, 'link-to-real.md')

    expect(result.ok).toBe(true)
  })

  it('異常系: ".."によるroot外への新規作成予定パスは拒否される', async () => {
    const result = await resolveRealPathWithinRoot(tempRoot, '../escape.md')

    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
  })

  it('異常系: root外の実体を指すシンボリックリンクは拒否される', async () => {
    writeFileSync(join(outsideDir, 'secret.txt'), 'secret')
    symlinkSync(join(outsideDir, 'secret.txt'), join(tempRoot, 'link-to-secret.txt'))

    const result = await resolveRealPathWithinRoot(tempRoot, 'link-to-secret.txt')

    expect(result).toEqual({ ok: false, reason: 'OUTSIDE_ROOT' })
  })
})
