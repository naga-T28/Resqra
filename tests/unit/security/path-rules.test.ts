import { describe, expect, it } from 'vitest'
import {
  createPathMatcher,
  createProtectedPathRules,
  createExcludedPathRules,
  DEFAULT_PROTECTED_PATH_PATTERNS
} from '../../../src/main/security/path-rules'

describe('createPathMatcher', () => {
  const matcher = createPathMatcher(['secrets/**', '*.key', '.env'])

  it('正常系: パターンに一致しないパスはfalseを返す', () => {
    expect(matcher.matches('docs/notes.md')).toBe(false)
  })

  it('異常系: ディレクトリパターンはその配下の任意の深さのファイルに一致する', () => {
    expect(matcher.matches('secrets/nested/token.txt')).toBe(true)
  })

  it('異常系: 拡張子パターンはトップレベルに限らず任意の深さで一致する', () => {
    expect(matcher.matches('credentials/oauth/token.key')).toBe(true)
  })

  it('境界値: 部分一致ではなくファイル名全体で一致を判定する（誤検知しない）', () => {
    expect(matcher.matches('notes.env.md')).toBe(false)
  })

  it('境界値: 先頭のスラッシュやバックスラッシュを正規化してから判定する', () => {
    expect(matcher.matches('/.env')).toBe(true)
    expect(matcher.matches('secrets\\nested\\token.txt')).toBe(true)
  })
})

describe('createProtectedPathRules', () => {
  it('正常系: DEFAULT_PROTECTED_PATH_PATTERNSはrequirements.md 18.2節の既定候補と一致する', () => {
    expect(DEFAULT_PROTECTED_PATH_PATTERNS).toEqual([
      'data/raw/**',
      'secrets/**',
      '.env',
      '*.key',
      '*.pem'
    ])
  })

  it('正常系: 保護パスに一致しないファイルはすべての用途で許可される', () => {
    const rules = createProtectedPathRules()
    const safePath = 'docs/notes.md'

    expect(rules.isAiReadDenied(safePath)).toBe(false)
    expect(rules.isAiWriteDenied(safePath)).toBe(false)
    expect(rules.requiresHistoryStorageWarning(safePath)).toBe(false)
    expect(rules.requiresExternalSendWarning(safePath)).toBe(false)
    expect(rules.requiresDeleteConfirmation(safePath)).toBe(false)
  })

  it('異常系: 既定の保護パス候補に一致するパスはAI読み込み・書き込みがいずれも禁止と判定される', () => {
    const rules = createProtectedPathRules()
    const protectedPath = 'data/raw/participant-01.csv'

    expect(rules.isAiReadDenied(protectedPath)).toBe(true)
    expect(rules.isAiWriteDenied(protectedPath)).toBe(true)
  })

  it('異常系: 同じ保護パスでも履歴保存・外部送信・削除は「警告/確認」であり、AI禁止とは別の判定関数で表現される', () => {
    const rules = createProtectedPathRules()
    const protectedPath = 'data/raw/participant-01.csv'

    expect(rules.requiresHistoryStorageWarning(protectedPath)).toBe(true)
    expect(rules.requiresExternalSendWarning(protectedPath)).toBe(true)
    expect(rules.requiresDeleteConfirmation(protectedPath)).toBe(true)
  })

  it('正常系: 独自の保護パスパターンを指定できる', () => {
    const rules = createProtectedPathRules(['literature/private/**'])

    expect(rules.isAiReadDenied('literature/private/interview.txt')).toBe(true)
    expect(rules.isAiReadDenied('data/raw/participant-01.csv')).toBe(false)
  })

  it.each(['secrets/token.pem', '.env', 'config/id.key'])(
    '異常系: 既定候補 %s はAI読み込みが禁止される',
    (protectedPath) => {
      const rules = createProtectedPathRules()
      expect(rules.isAiReadDenied(protectedPath)).toBe(true)
    }
  )
})

describe('createExcludedPathRules（除外パス判定、TASK-070）', () => {
  it('正常系: 指定したパターンに一致するパスが検索・AIコンテキスト・履歴のすべてで除外される', () => {
    const rules = createExcludedPathRules(['literature/archive/**'])
    const excludedPath = 'literature/archive/old-paper.pdf'

    expect(rules.isSearchExcluded(excludedPath)).toBe(true)
    expect(rules.isAiContextExcluded(excludedPath)).toBe(true)
    expect(rules.isHistoryExcluded(excludedPath)).toBe(true)
  })

  it('異常系: パターンに一致しないパスは除外されない', () => {
    const rules = createExcludedPathRules(['literature/archive/**'])

    expect(rules.isSearchExcluded('outputs/reports/daily/2026-07-28.md')).toBe(false)
  })

  it('境界値: パターン未指定（既定）の場合は何も除外されない', () => {
    const rules = createExcludedPathRules()

    expect(rules.isSearchExcluded('literature/archive/old-paper.pdf')).toBe(false)
  })

  it('正常系: 保護パス判定（createProtectedPathRules）とは独立して動作する', () => {
    const protectedRules = createProtectedPathRules(['secrets/**'])
    const excludedRules = createExcludedPathRules(['literature/archive/**'])

    expect(protectedRules.isAiReadDenied('literature/archive/old-paper.pdf')).toBe(false)
    expect(excludedRules.isSearchExcluded('secrets/token.pem')).toBe(false)
  })
})
