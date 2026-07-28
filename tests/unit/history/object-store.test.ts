import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  getObjectsDirPath,
  hasObject,
  loadObject,
  saveObject
} from '../../../src/main/history/object-store'

describe('object-store（コンテンツハッシュ + オブジェクトストア）', () => {
  let workDir: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-object-store-test-'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 保存した内容をハッシュ値で指定して元の内容のまま取得できる', async () => {
    const contentHash = await saveObject(workDir, 'hello world')

    const content = await loadObject(workDir, contentHash)

    expect(content.toString('utf-8')).toBe('hello world')
  })

  it('正常系: 同一内容を2回保存しても、オブジェクトストア上には1ファイルしか作成されない', async () => {
    const hash1 = await saveObject(workDir, 'duplicate content')
    const hash2 = await saveObject(workDir, 'duplicate content')

    expect(hash1).toBe(hash2)
    const subDirPath = path.join(getObjectsDirPath(workDir), hash1.slice(0, 2))
    const files = await readdir(subDirPath)
    expect(files).toEqual([hash1])
  })

  it('正常系: 異なる内容は異なるハッシュ値で別々に保存される', async () => {
    const hashA = await saveObject(workDir, 'content A')
    const hashB = await saveObject(workDir, 'content B')

    expect(hashA).not.toBe(hashB)
    expect(await hasObject(workDir, hashA)).toBe(true)
    expect(await hasObject(workDir, hashB)).toBe(true)
  })

  it('正常系: バイナリ（非UTF-8）データも圧縮・展開後に内容が一致する', async () => {
    const binary = Buffer.from([0x00, 0xff, 0x10, 0x20, 0xfe])

    const contentHash = await saveObject(workDir, binary)
    const content = await loadObject(workDir, contentHash)

    expect(content.equals(binary)).toBe(true)
  })

  it('異常系: 未保存のハッシュに対してhasObjectはfalseを返す', async () => {
    const unknownHash = '0'.repeat(64)

    expect(await hasObject(workDir, unknownHash)).toBe(false)
  })

  it('異常系: 未保存のハッシュを指定してloadObjectを呼ぶとエラーになる', async () => {
    const unknownHash = '0'.repeat(64)

    await expect(loadObject(workDir, unknownHash)).rejects.toThrow()
  })
})
