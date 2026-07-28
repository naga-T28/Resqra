import { promises as fsPromises } from 'node:fs'
import { resolveRealPathWithinRoot } from '../security/path-guard'
import { createPathMatcher } from '../security/path-rules'

export interface FileTreeEntry {
  readonly name: string
  readonly relativePath: string
  readonly type: 'file' | 'directory'
}

// design.md 6.5節・21章の既定除外（chokidar監視・検索インデックスと同じ対象）。
// ファイルツリー表示でも同様に、これらは存在自体を表示しない。
export const DEFAULT_TREE_EXCLUDED_PATTERNS = [
  'node_modules',
  'node_modules/**',
  '.researchflow/history',
  '.researchflow/history/**',
  '.git',
  '.git/**'
] as const

export interface ListDirectorySuccess {
  readonly ok: true
  readonly entries: readonly FileTreeEntry[]
}

export interface ListDirectoryFailure {
  readonly ok: false
  readonly reason: 'OUTSIDE_ROOT' | 'NOT_FOUND' | 'NOT_A_DIRECTORY'
}

export type ListDirectoryResult = ListDirectorySuccess | ListDirectoryFailure

function compareEntries(a: FileTreeEntry, b: FileTreeEntry): number {
  if (a.type !== b.type) {
    return a.type === 'directory' ? -1 : 1
  }
  return a.name.localeCompare(b.name)
}

/**
 * 指定ディレクトリの直下の子要素だけを返す（遅延読み込み、design.md 6.6節）。
 * `relativePath`はTASK-005のシンボリックリンク対応ガードで検証してから読み取る。
 */
export async function listDirectory(
  rootPath: string,
  relativePath: string
): Promise<ListDirectoryResult> {
  const resolved = await resolveRealPathWithinRoot(rootPath, relativePath)
  if (!resolved.ok) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }

  let dirents
  try {
    dirents = await fsPromises.readdir(resolved.absolutePath, { withFileTypes: true })
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') {
      return { ok: false, reason: 'NOT_FOUND' }
    }
    if (code === 'ENOTDIR') {
      return { ok: false, reason: 'NOT_A_DIRECTORY' }
    }
    throw error
  }

  const excludedMatcher = createPathMatcher(DEFAULT_TREE_EXCLUDED_PATTERNS)
  const entries: FileTreeEntry[] = []
  for (const dirent of dirents) {
    const entryRelativePath = relativePath ? `${relativePath}/${dirent.name}` : dirent.name
    if (excludedMatcher.matches(entryRelativePath)) {
      continue
    }
    entries.push({
      name: dirent.name,
      relativePath: entryRelativePath,
      type: dirent.isDirectory() ? 'directory' : 'file'
    })
  }

  entries.sort(compareEntries)
  return { ok: true, entries }
}
