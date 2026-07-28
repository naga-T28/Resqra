import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import { useProjectContext } from '../../app/ProjectContext'
import { FileTree } from './FileTree'
import { StandardFileShortcuts } from './StandardFileShortcuts'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface FilePanelProps {
  /** Markdownファイルを開く操作が行われたときに呼ばれる（TASK-041）。 */
  readonly onOpenFile?: (rootPath: string, relativePath: string) => void
}

/**
 * requirements.md 5.2節「ファイル」タブ（TASK-041）。TASK-015の`FileTree`と
 * TASK-018の`StandardFileShortcuts`を組み合わせ、選択中プロジェクトのrootPathを
 * 解決したうえで両コンポーネントへ渡す。
 */
export function FilePanel(props: FilePanelProps): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [rootPath, setRootPath] = useState<string | null>(null)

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

  function handleOpenFile(relativePath: string): void {
    if (!rootPath) {
      return
    }
    props.onOpenFile?.(rootPath, relativePath)
  }

  return (
    <div data-testid="file-panel">
      {rootPath && <StandardFileShortcuts rootPath={rootPath} onOpenFile={handleOpenFile} />}
      <FileTree onOpenFile={handleOpenFile} />
    </div>
  )
}
