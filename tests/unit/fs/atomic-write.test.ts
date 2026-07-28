import { promises as fsPromises } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { atomicWriteFile } from '../../../src/main/fs/atomic-write'

describe('atomicWriteFile', () => {
  let workDir: string
  let targetFilePath: string

  beforeEach(async () => {
    workDir = await fsPromises.mkdtemp(path.join(tmpdir(), 'resqra-atomic-write-test-'))
    targetFilePath = path.join(workDir, 'target.txt')
  })

  afterEach(async () => {
    await fsPromises.rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 書込みが成功し、対象ファイルの内容が期待どおりになる', async () => {
    await atomicWriteFile(targetFilePath, 'hello atomic write')

    const content = await fsPromises.readFile(targetFilePath, 'utf-8')
    expect(content).toBe('hello atomic write')
  })

  it('正常系: Bufferデータも書き込める', async () => {
    await atomicWriteFile(targetFilePath, Buffer.from('binary-safe-content'))

    const content = await fsPromises.readFile(targetFilePath, 'utf-8')
    expect(content).toBe('binary-safe-content')
  })

  it('正常系: 書込み後に一時ファイルが残存しない', async () => {
    await atomicWriteFile(targetFilePath, 'content')

    const entries = await fsPromises.readdir(workDir)
    expect(entries).toEqual(['target.txt'])
  })

  it('異常系: rename前に処理が中断すると、元ファイルの内容が変化しない', async () => {
    await fsPromises.writeFile(targetFilePath, 'original content', 'utf-8')
    const renameSpy = vi
      .spyOn(fsPromises, 'rename')
      .mockRejectedValueOnce(new Error('simulated crash'))

    await expect(atomicWriteFile(targetFilePath, 'new content')).rejects.toThrow('simulated crash')

    const content = await fsPromises.readFile(targetFilePath, 'utf-8')
    expect(content).toBe('original content')

    renameSpy.mockRestore()
  })
})
