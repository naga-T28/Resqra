import { promises as fsPromises } from 'node:fs'
import path from 'node:path'
import { createPathMatcher, type PathMatcher } from '../security/path-rules'
import { DEFAULT_TREE_EXCLUDED_PATTERNS } from '../fs/tree'

export interface SearchIndexEntry {
  readonly relativePath: string
  readonly fileName: string
  readonly headings: readonly string[]
  readonly taskId: string | null
  readonly tags: readonly string[]
  readonly date: string | null
  readonly content: string
}

const FRONT_MATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/
const HEADING_LINE_PATTERN = /^#{1,6}\s+(.*)$/
const TASK_ID_IN_FILENAME_PATTERN = /^(TASK-\d+)/

function extractFrontMatterField(frontMatterBody: string, field: string): string | null {
  const pattern = new RegExp(`^${field}:\\s*(.*)$`, 'm')
  const match = pattern.exec(frontMatterBody)
  return match ? match[1].trim() : null
}

function parseTags(rawTagsValue: string | null): readonly string[] {
  if (!rawTagsValue) {
    return []
  }
  return rawTagsValue
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((tag) => tag.trim().replace(/^['"]|['"]$/g, ''))
    .filter((tag) => tag.length > 0)
}

/**
 * requirements.md 10.2節の標準テンプレート（TASK-023）と同様の簡易Front Matter抽出で、
 * Markdownファイル1件からインデックスエントリを組み立てる。
 */
function parseMarkdownFile(relativePath: string, content: string): SearchIndexEntry {
  const frontMatterMatch = FRONT_MATTER_PATTERN.exec(content)
  const frontMatterBody = frontMatterMatch ? frontMatterMatch[1] : ''
  const body = frontMatterMatch ? content.slice(frontMatterMatch[0].length) : content

  const headings: string[] = []
  for (const line of body.split(/\r?\n/)) {
    const headingMatch = HEADING_LINE_PATTERN.exec(line)
    if (headingMatch) {
      headings.push(headingMatch[1].trim())
    }
  }

  const fileName = path.basename(relativePath)
  const taskId =
    extractFrontMatterField(frontMatterBody, 'id') ??
    TASK_ID_IN_FILENAME_PATTERN.exec(fileName)?.[1] ??
    null
  const tags = parseTags(extractFrontMatterField(frontMatterBody, 'tags'))
  const date = extractFrontMatterField(frontMatterBody, 'created')

  return { relativePath, fileName, headings, taskId, tags, date, content }
}

function toNonMarkdownEntry(relativePath: string): SearchIndexEntry {
  return {
    relativePath,
    fileName: path.basename(relativePath),
    headings: [],
    taskId: null,
    tags: [],
    date: null,
    content: ''
  }
}

async function collectFileRelativePaths(
  rootPath: string,
  matcher: PathMatcher,
  dirRelativePath: string,
  out: string[]
): Promise<void> {
  const absoluteDirPath = path.join(rootPath, dirRelativePath)
  const dirents = await fsPromises.readdir(absoluteDirPath, { withFileTypes: true })
  for (const dirent of dirents) {
    const entryRelativePath = dirRelativePath ? `${dirRelativePath}/${dirent.name}` : dirent.name
    if (matcher.matches(entryRelativePath)) {
      continue
    }
    if (dirent.isDirectory()) {
      await collectFileRelativePaths(rootPath, matcher, entryRelativePath, out)
    } else if (dirent.isFile()) {
      out.push(entryRelativePath)
    }
  }
}

/**
 * requirements.md 16.1節の検索インデックス構築（TASK-048）。ファイル名は全ファイルを
 * 対象とし、本文全文・見出し・TASK ID・タグ・日付はMarkdownファイル（`.md`）のみを
 * 対象とする。`node_modules/`等の既定除外はTASK-015のファイルツリーと同じ規則
 * （`DEFAULT_TREE_EXCLUDED_PATTERNS`）を再利用する。呼び出しごとにルート配下を
 * 再走査する（永続化・増分更新は対象外）。
 * `excludedPaths`（TASK-070、requirements.md 26.1節）はプロジェクト設定の除外パスで、
 * 既定除外パターンに追加する形で走査対象から除く。
 */
export async function buildSearchIndex(
  rootPath: string,
  excludedPaths: readonly string[] = []
): Promise<readonly SearchIndexEntry[]> {
  const matcher = createPathMatcher([...DEFAULT_TREE_EXCLUDED_PATTERNS, ...excludedPaths])
  const relativePaths: string[] = []
  await collectFileRelativePaths(rootPath, matcher, '', relativePaths)

  const entries: SearchIndexEntry[] = []
  for (const relativePath of relativePaths) {
    if (!relativePath.toLowerCase().endsWith('.md')) {
      entries.push(toNonMarkdownEntry(relativePath))
      continue
    }
    const content = await fsPromises.readFile(path.join(rootPath, relativePath), 'utf-8')
    entries.push(parseMarkdownFile(relativePath, content))
  }

  return entries
}
