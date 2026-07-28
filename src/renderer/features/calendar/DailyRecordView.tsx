import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import { useProjectContext } from '../../app/ProjectContext'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface DailyRecordViewProps {
  /** 対象日のノートを開く操作が行われたときに呼ばれる（TASK-051）。 */
  readonly onOpenNote?: (rootPath: string, relativePath: string) => void
}

/**
 * requirements.md 11.2節の日次記録ビュー（TASK-051）。「カレンダー」タブの最小構成として、
 * 日付入力から対象日のノート（`outputs/reports/daily/<date>.md`）を確保し、既存の
 * `SplitView`（TASK-049）で編集できるよう、開いたファイルを呼び出し元へ委ねる。
 * 月間グリッド表示自体はTASK-052の対象。
 */
export function DailyRecordView(props: DailyRecordViewProps): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [date, setDate] = useState('')
  const [error, setError] = useState<string | null>(null)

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

  async function handleOpen(): Promise<void> {
    setError(null)
    if (!rootPath || !date) {
      return
    }
    const result = await window.resqra.fs.ensureDailyNote({ rootPath, date })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    props.onOpenNote?.(rootPath, result.data.relativePath)
  }

  return (
    <div data-testid="daily-record-view">
      <label>
        日付
        <input
          type="date"
          aria-label="日付"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </label>
      <button type="button" onClick={() => void handleOpen()} disabled={!rootPath || !date}>
        開く
      </button>
      {error && <div data-testid="daily-record-error">{error}</div>}
    </div>
  )
}
