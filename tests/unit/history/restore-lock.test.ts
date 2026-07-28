import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  acquireRestoreLock,
  releaseRestoreLock,
  isRestoreLocked
} from '../../../src/main/history/restore-lock'

describe('restore-lock（復元排他ロック、TASK-061）', () => {
  let rootPath: string

  beforeEach(async () => {
    rootPath = await mkdtemp(path.join(tmpdir(), 'resqra-restore-lock-test-'))
  })

  afterEach(async () => {
    await rm(rootPath, { recursive: true, force: true })
  })

  it('正常系: ロックされていない状態で取得すると成功し、isRestoreLockedがtrueになる', async () => {
    expect(await isRestoreLocked(rootPath)).toBe(false)

    const result = await acquireRestoreLock(rootPath)

    expect(result).toEqual({ ok: true })
    expect(await isRestoreLocked(rootPath)).toBe(true)
  })

  it('異常系: 既にロックされている状態で再取得するとALREADY_LOCKEDで失敗する', async () => {
    await acquireRestoreLock(rootPath)

    const result = await acquireRestoreLock(rootPath)

    expect(result).toEqual({ ok: false, reason: 'ALREADY_LOCKED' })
  })

  it('正常系: 解放すると再度取得でき、isRestoreLockedがfalseに戻る', async () => {
    await acquireRestoreLock(rootPath)

    await releaseRestoreLock(rootPath)

    expect(await isRestoreLocked(rootPath)).toBe(false)
    const result = await acquireRestoreLock(rootPath)
    expect(result).toEqual({ ok: true })
  })

  it('境界値: ロックが存在しない状態での解放はエラーにならない', async () => {
    await expect(releaseRestoreLock(rootPath)).resolves.toBeUndefined()
  })
})
