import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import { useProjectContext } from '../../app/ProjectContext'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface SearchPanelProps {
  /** 検索結果のファイルを開く操作が行われたときに呼ばれる（TASK-057）。 */
  readonly onOpenFile?: (rootPath: string, relativePath: string) => void
}

interface SearchResultItem {
  readonly relativePath: string
  readonly fileName: string
  readonly excerpt: string
}

/**
 * requirements.md 16.1節・16.2節のプロジェクト内検索UI（TASK-057）。既定では
 * 現在のプロジェクト（`rootPath`）のみを対象とする。コマンドパレット・検索範囲の
 * 選択は対象外（今回行わないこと節）。
 */
export function SearchPanel(props: SearchPanelProps): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [keyword, setKeyword] = useState('')
  const [results, setResults] = useState<readonly SearchResultItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadRootPath(): Promise<void> {
      setRootPath(null)
      if (!activeProjectId) {
        return
      }
      const result = await window.resqra.project.list()
      if (cancelled || !result.ok) {
        return
      }
      const project = result.data.projects.find((item) => item.id === activeProjectId)
      setRootPath(project?.rootPath ?? null)
    }

    void loadRootPath()
    return () => {
      cancelled = true
    }
  }, [activeProjectId])

  async function handleSearch(): Promise<void> {
    setError(null)
    if (!rootPath || !keyword) {
      return
    }
    const result = await window.resqra.search.query({ rootPath, keyword })
    setHasSearched(true)
    if (!result.ok) {
      setError(result.error.message)
      setResults([])
      return
    }
    setResults(result.data.results)
  }

  function handleResultClick(relativePath: string): void {
    if (!rootPath) {
      return
    }
    props.onOpenFile?.(rootPath, relativePath)
  }

  return (
    <div data-testid="search-panel">
      <input
        type="text"
        aria-label="検索キーワード"
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            void handleSearch()
          }
        }}
      />
      <button type="button" onClick={() => void handleSearch()} disabled={!rootPath || !keyword}>
        検索
      </button>
      {error && <div data-testid="search-error">{error}</div>}
      {hasSearched && results.length === 0 && !error && (
        <div data-testid="search-empty-result">該当するファイルが見つかりませんでした</div>
      )}
      <ul data-testid="search-result-list">
        {results.map((result) => (
          <li key={result.relativePath}>
            <button
              type="button"
              data-testid="search-result-item"
              onClick={() => handleResultClick(result.relativePath)}
            >
              {result.fileName}
              {result.excerpt && <span> — {result.excerpt}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
