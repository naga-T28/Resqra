import ignore, { type Ignore } from 'ignore'

export interface PathMatcher {
  matches(relativePath: string): boolean
}

/**
 * .gitignore互換のglobパターン群をコンパイルする（design.md 6.3節）。
 * パスを区切り文字を含まないパターン（例: `*.key`）は、トップレベルに限らず
 * 任意の深さのファイルにも一致する（.gitignoreの慣習と同じ）。
 */
export function createPathMatcher(patterns: readonly string[]): PathMatcher {
  const matcher: Ignore = ignore().add([...patterns])

  return {
    matches(relativePath: string): boolean {
      const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '')
      if (normalized === '' || normalized === '.') {
        return false
      }
      return matcher.ignores(normalized)
    }
  }
}

// requirements.md 18.2節の既定保護パス候補。
export const DEFAULT_PROTECTED_PATH_PATTERNS = [
  'data/raw/**',
  'secrets/**',
  '.env',
  '*.key',
  '*.pem'
] as const

export interface ProtectedPathRules {
  /** AIによる読み込みを禁止するかどうか。 */
  isAiReadDenied(relativePath: string): boolean
  /** AIによる書き込みを禁止するかどうか。 */
  isAiWriteDenied(relativePath: string): boolean
  /** 履歴保存・エクスポート対象への追加警告が必要かどうか（禁止ではない）。 */
  requiresHistoryStorageWarning(relativePath: string): boolean
  /** 外部送信警告が必要かどうか（禁止ではない）。 */
  requiresExternalSendWarning(relativePath: string): boolean
  /** 削除時の再確認が必要かどうか。 */
  requiresDeleteConfirmation(relativePath: string): boolean
}

/**
 * 保護パスパターン（既定はDEFAULT_PROTECTED_PATH_PATTERNS）から、
 * 用途別の判定関数群を作る（design.md 6.3, 9.2 / requirements.md 18.2節）。
 * 同じ保護パス一致でも、用途によって「禁止」と「警告のみ」を区別するため、
 * 関数を分けて公開する（呼び出し側が意味を取り違えないようにするため）。
 */
export function createProtectedPathRules(
  patterns: readonly string[] = DEFAULT_PROTECTED_PATH_PATTERNS
): ProtectedPathRules {
  const matcher = createPathMatcher(patterns)

  return {
    isAiReadDenied: (relativePath) => matcher.matches(relativePath),
    isAiWriteDenied: (relativePath) => matcher.matches(relativePath),
    requiresHistoryStorageWarning: (relativePath) => matcher.matches(relativePath),
    requiresExternalSendWarning: (relativePath) => matcher.matches(relativePath),
    requiresDeleteConfirmation: (relativePath) => matcher.matches(relativePath)
  }
}

export interface ExcludedPathRules {
  /** 検索結果から除外するかどうか。 */
  isSearchExcluded(relativePath: string): boolean
  /** AIコンテキスト候補から除外するかどうか。 */
  isAiContextExcluded(relativePath: string): boolean
  /** 履歴（チェックポイント）保存対象から除外するかどうか。 */
  isHistoryExcluded(relativePath: string): boolean
}

/**
 * requirements.md 26.1節の`excludedPaths`（検索・AI・履歴等の除外パス）から、
 * 用途別の判定関数群を作る（TASK-070）。保護パス（`DEFAULT_PROTECTED_PATH_PATTERNS`、
 * AI読み書きの禁止）とは独立した別概念であり、既定値は空配列（除外パスなし）とする。
 */
export function createExcludedPathRules(patterns: readonly string[] = []): ExcludedPathRules {
  const matcher = createPathMatcher(patterns)

  return {
    isSearchExcluded: (relativePath) => matcher.matches(relativePath),
    isAiContextExcluded: (relativePath) => matcher.matches(relativePath),
    isHistoryExcluded: (relativePath) => matcher.matches(relativePath)
  }
}
