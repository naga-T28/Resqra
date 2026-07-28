import { searchQueryContract } from '../../shared/ipc-contract/channels/search'
import { buildSearchIndex, type SearchIndexEntry } from '../search/index-builder'
import { createConfigStore } from '../project/config-store'
import { registerIpcHandler } from './registry'

export interface SearchResultEntry {
  readonly relativePath: string
  readonly fileName: string
  readonly excerpt: string
}

const EXCERPT_CONTEXT_LENGTH = 30

function buildExcerpt(entry: SearchIndexEntry, keywordLower: string): string {
  if (!entry.content) {
    return ''
  }
  const matchIndex = entry.content.toLowerCase().indexOf(keywordLower)
  if (matchIndex === -1) {
    return ''
  }
  const start = Math.max(0, matchIndex - EXCERPT_CONTEXT_LENGTH)
  const end = Math.min(
    entry.content.length,
    matchIndex + keywordLower.length + EXCERPT_CONTEXT_LENGTH
  )
  return entry.content.slice(start, end).trim()
}

function matchesKeyword(entry: SearchIndexEntry, keywordLower: string): boolean {
  return (
    entry.fileName.toLowerCase().includes(keywordLower) ||
    (entry.taskId?.toLowerCase().includes(keywordLower) ?? false) ||
    entry.tags.some((tag) => tag.toLowerCase().includes(keywordLower)) ||
    entry.headings.some((heading) => heading.toLowerCase().includes(keywordLower)) ||
    entry.content.toLowerCase().includes(keywordLower)
  )
}

/**
 * requirements.md 16.1節の検索実行ロジック（TASK-057）。TASK-048の`buildSearchIndex`を
 * 呼び出しごとに再構築し、ファイル名・本文・見出し・TASK ID・タグへの大文字小文字を
 * 区別しない部分一致でキーワードをフィルタする。正規表現検索・永続化・増分更新は対象外
 * （今回行わないこと節）。
 * プロジェクト設定の`excludedPaths`（TASK-070）を読み込み、検索対象から除外する。
 */
export async function runSearchQuery(
  rootPath: string,
  keyword: string
): Promise<readonly SearchResultEntry[]> {
  const config = await createConfigStore(rootPath).readConfig()
  const entries = await buildSearchIndex(rootPath, config.excludedPaths)
  const keywordLower = keyword.toLowerCase()

  return entries
    .filter((entry) => matchesKeyword(entry, keywordLower))
    .map((entry) => ({
      relativePath: entry.relativePath,
      fileName: entry.fileName,
      excerpt: buildExcerpt(entry, keywordLower)
    }))
}

/** requirements.md 16.1節・16.2節の検索UI用IPC（TASK-057）。 */
export function registerSearchIpcHandlers(): void {
  registerIpcHandler(searchQueryContract, async (input) => {
    const results = await runSearchQuery(input.rootPath, input.keyword)
    return { results }
  })
}
