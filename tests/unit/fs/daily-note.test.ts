import { describe, expect, it } from 'vitest'
import { resolveDailyNoteRelativePath } from '../../../src/main/fs/daily-note'

describe('resolveDailyNoteRelativePath（日付→相対パス解決）', () => {
  it('正常系: YYYY-MM-DD形式から outputs/reports/daily/<date>.md を導出する', () => {
    const result = resolveDailyNoteRelativePath('2026-07-27')

    expect(result).toEqual({ ok: true, relativePath: 'outputs/reports/daily/2026-07-27.md' })
  })

  it('異常系: 不正な日付形式（区切りなし）を拒否する', () => {
    const result = resolveDailyNoteRelativePath('20260727')

    expect(result).toEqual({ ok: false, reason: 'INVALID_DATE' })
  })

  it('異常系: 空文字列を拒否する', () => {
    const result = resolveDailyNoteRelativePath('')

    expect(result).toEqual({ ok: false, reason: 'INVALID_DATE' })
  })

  it('異常系: パストラバーサルを試みる値を拒否する', () => {
    const result = resolveDailyNoteRelativePath('../../etc/passwd')

    expect(result).toEqual({ ok: false, reason: 'INVALID_DATE' })
  })
})
