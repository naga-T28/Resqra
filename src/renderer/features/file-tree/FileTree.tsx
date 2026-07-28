import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { FileTreeEntry } from '../../../shared/ipc-contract/channels/fs'
import { useProjectContext } from '../../app/ProjectContext'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface FileTreeProps {
  /** Markdownファイルをクリックしたときに呼ばれる（TASK-041）。ディレクトリのクリックは開閉のみを行う。 */
  readonly onOpenFile?: (relativePath: string) => void
}

/**
 * requirements.md 8.1節・21章のファイルツリー表示（遅延読み込み）。
 * `activeProjectId`（TASK-010のproject:switchedをProjectContext経由で反映）が
 * 変わるたびにルートから再取得する。
 * お気に入り・変更ファイル表示・拡張子フィルタはTASK-024で追加。
 */
export function FileTree(props: FileTreeProps = {}): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [entries, setEntries] = useState<readonly FileTreeEntry[]>([])
  const [childrenByPath, setChildrenByPath] = useState<Record<string, readonly FileTreeEntry[]>>({})
  const [expandedPaths, setExpandedPaths] = useState<ReadonlySet<string>>(new Set())
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [favoritePaths, setFavoritePaths] = useState<ReadonlySet<string>>(new Set())
  const [changedPaths, setChangedPaths] = useState<ReadonlySet<string>>(new Set())
  const [changedOnly, setChangedOnly] = useState(false)
  const [extensionFilter, setExtensionFilter] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadRoot(): Promise<void> {
      setChildrenByPath({})
      setExpandedPaths(new Set())
      setEntries([])
      setRootPath(null)
      setErrorMessage(null)
      setFavoritePaths(new Set())
      setChangedPaths(new Set())

      if (!activeProjectId) {
        return
      }

      const listResult = await window.resqra.project.list()
      if (cancelled) return
      if (!listResult.ok) {
        setErrorMessage(listResult.error.message)
        return
      }

      const project = listResult.data.projects.find((item) => item.id === activeProjectId)
      if (!project) {
        return
      }

      const treeResult = await window.resqra.fs.listDirectory({
        rootPath: project.rootPath,
        relativePath: ''
      })
      if (cancelled) return
      if (!treeResult.ok) {
        setErrorMessage(treeResult.error.message)
        return
      }

      const favoritesResult = await window.resqra.fs.listFavorites({ rootPath: project.rootPath })
      if (cancelled) return

      setRootPath(project.rootPath)
      setEntries(treeResult.data.entries)
      if (favoritesResult.ok) {
        setFavoritePaths(new Set(favoritesResult.data.relativePaths))
      }
    }

    void loadRoot()
    return () => {
      cancelled = true
    }
  }, [activeProjectId])

  useEffect(() => {
    if (!rootPath) {
      return
    }

    return window.resqra.fs.onChanged((event) => {
      setChangedPaths((previous) => {
        const next = new Set(previous)
        if (event.changeType === 'deleted') {
          next.delete(event.relativePath)
        } else {
          next.add(event.relativePath)
        }
        return next
      })
    })
  }, [rootPath])

  async function toggleFavorite(entry: FileTreeEntry): Promise<void> {
    if (!rootPath) {
      return
    }

    if (favoritePaths.has(entry.relativePath)) {
      const result = await window.resqra.fs.removeFavorite({
        rootPath,
        relativePath: entry.relativePath
      })
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setFavoritePaths((previous) => {
        const next = new Set(previous)
        next.delete(entry.relativePath)
        return next
      })
      return
    }

    const result = await window.resqra.fs.addFavorite({
      rootPath,
      relativePath: entry.relativePath
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setFavoritePaths((previous) => new Set(previous).add(entry.relativePath))
  }

  function matchesFilters(entry: FileTreeEntry): boolean {
    if (entry.type === 'directory') {
      return true
    }
    if (changedOnly && !changedPaths.has(entry.relativePath)) {
      return false
    }
    const normalizedFilter = extensionFilter.trim().replace(/^\./, '')
    if (
      normalizedFilter &&
      !entry.name.toLowerCase().endsWith(`.${normalizedFilter.toLowerCase()}`)
    ) {
      return false
    }
    return true
  }

  async function handleToggle(entry: FileTreeEntry): Promise<void> {
    if (entry.type !== 'directory' || !rootPath) {
      return
    }

    if (expandedPaths.has(entry.relativePath)) {
      const next = new Set(expandedPaths)
      next.delete(entry.relativePath)
      setExpandedPaths(next)
      return
    }

    const next = new Set(expandedPaths)
    next.add(entry.relativePath)
    setExpandedPaths(next)

    if (!childrenByPath[entry.relativePath]) {
      const result = await window.resqra.fs.listDirectory({
        rootPath,
        relativePath: entry.relativePath
      })
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setChildrenByPath((previous) => ({
        ...previous,
        [entry.relativePath]: result.data.entries
      }))
    }
  }

  function handleEntryClick(entry: FileTreeEntry): void {
    if (entry.type === 'directory') {
      void handleToggle(entry)
      return
    }
    if (entry.name.toLowerCase().endsWith('.md')) {
      props.onOpenFile?.(entry.relativePath)
    }
  }

  function renderEntries(list: readonly FileTreeEntry[]): JSX.Element {
    return (
      <ul>
        {list.filter(matchesFilters).map((entry) => (
          <li
            key={entry.relativePath}
            data-testid="file-tree-entry"
            data-type={entry.type}
            data-favorite={favoritePaths.has(entry.relativePath)}
            data-changed={changedPaths.has(entry.relativePath)}
          >
            <button
              type="button"
              data-testid="file-tree-entry-favorite-toggle"
              onClick={() => void toggleFavorite(entry)}
            >
              {favoritePaths.has(entry.relativePath) ? '★' : '☆'}
            </button>
            <span onClick={() => handleEntryClick(entry)}>{entry.name}</span>
            {entry.type === 'directory' &&
              expandedPaths.has(entry.relativePath) &&
              childrenByPath[entry.relativePath] &&
              renderEntries(childrenByPath[entry.relativePath])}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div data-testid="file-tree">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <div data-testid="file-tree-filters">
        <label>
          <input
            type="checkbox"
            data-testid="file-tree-changed-only-toggle"
            checked={changedOnly}
            onChange={(event) => setChangedOnly(event.target.checked)}
          />
          変更ファイルのみ表示
        </label>
        <input
          type="text"
          data-testid="file-tree-extension-filter"
          placeholder="拡張子（例: md）"
          value={extensionFilter}
          onChange={(event) => setExtensionFilter(event.target.value)}
        />
      </div>
      {renderEntries(entries)}
    </div>
  )
}
