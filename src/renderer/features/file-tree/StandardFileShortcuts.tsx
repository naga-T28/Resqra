import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { FileTreeEntry } from '../../../shared/ipc-contract/channels/fs'
import {
  PRIMARY_MANAGEMENT_FILE_NAMES,
  STANDARD_DIRECTORY_NAMES
} from '../../../shared/types/standard-layout'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface StandardFileShortcutsProps {
  readonly rootPath: string
  /** ショートカットをクリックしたときに呼ばれる。実際のファイルオープンは呼び出し側に委ねる。 */
  readonly onOpenFile?: (relativePath: string) => void
}

const STANDARD_DIRECTORY_NAME_SET = new Set<string>(STANDARD_DIRECTORY_NAMES)
const PRIMARY_MANAGEMENT_FILE_NAME_SET = new Set<string>(PRIMARY_MANAGEMENT_FILE_NAMES)

/**
 * requirements.md 7.1節・7.2節の標準ディレクトリ・主要管理ファイルの専用表示。
 * 標準構成が存在しないプロジェクトではどちらの一覧も空になり、エラーにはならない。
 */
export function StandardFileShortcuts(props: StandardFileShortcutsProps): JSX.Element {
  const [rootEntries, setRootEntries] = useState<readonly FileTreeEntry[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      const result = await window.resqra.fs.listDirectory({
        rootPath: props.rootPath,
        relativePath: ''
      })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setErrorMessage(null)
      setRootEntries(result.data.entries)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath])

  const standardDirectories = rootEntries.filter(
    (entry) => entry.type === 'directory' && STANDARD_DIRECTORY_NAME_SET.has(entry.name)
  )
  const primaryManagementFiles = rootEntries.filter(
    (entry) => entry.type === 'file' && PRIMARY_MANAGEMENT_FILE_NAME_SET.has(entry.name)
  )

  return (
    <div data-testid="standard-file-shortcuts">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <ul data-testid="standard-directory-list">
        {standardDirectories.map((entry) => (
          <li key={entry.relativePath} data-testid="standard-directory-item">
            {entry.name}
          </li>
        ))}
      </ul>
      <ul data-testid="primary-management-file-list">
        {primaryManagementFiles.map((entry) => (
          <li key={entry.relativePath} data-testid="primary-management-file-item">
            <button type="button" onClick={() => props.onOpenFile?.(entry.relativePath)}>
              {entry.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
