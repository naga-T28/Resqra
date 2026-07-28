import {
  PRIMARY_MANAGEMENT_FILE_NAMES,
  STANDARD_DIRECTORY_NAMES
} from '../../shared/types/standard-layout'
import type { FileTreeEntry } from './tree'

/**
 * ルート直下のエントリ一覧から、標準ディレクトリ・主要管理ファイルを検出する
 * （requirements.md 7.1節・7.2節）。標準構成は必須ではないため、存在するものだけを返す
 * 純粋関数とする（fsアクセス自体はTASK-015の`listDirectory`に委ねる）。
 */
export function detectStandardDirectories(
  rootEntries: readonly FileTreeEntry[]
): readonly FileTreeEntry[] {
  const standardNames = new Set<string>(STANDARD_DIRECTORY_NAMES)
  return rootEntries.filter((entry) => entry.type === 'directory' && standardNames.has(entry.name))
}

export function detectPrimaryManagementFiles(
  rootEntries: readonly FileTreeEntry[]
): readonly FileTreeEntry[] {
  const fileNames = new Set<string>(PRIMARY_MANAGEMENT_FILE_NAMES)
  return rootEntries.filter((entry) => entry.type === 'file' && fileNames.has(entry.name))
}
