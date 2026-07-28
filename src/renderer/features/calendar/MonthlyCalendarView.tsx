import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface MonthlyCalendarViewProps {
  readonly rootPath: string
  readonly projectId: string
  /** 日付セルクリック時に、その日の日次記録ノートを開く操作が行われたときに呼ばれる（TASK-052）。 */
  readonly onOpenNote?: (rootPath: string, relativePath: string) => void
}

interface DaySummary {
  readonly date: string
  readonly completedTaskCount: number
  readonly checkpointCount: number
  readonly hasDueTask: boolean
  readonly changedFileNames: readonly string[]
  readonly updatedTaskTitles: readonly string[]
}

interface YearMonth {
  readonly year: number
  readonly month: number
}

function currentYearMonth(): YearMonth {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

function shiftYearMonth(current: YearMonth, delta: -1 | 1): YearMonth {
  const zeroBasedMonth = current.month - 1 + delta
  const year = current.year + Math.floor(zeroBasedMonth / 12)
  const month = ((zeroBasedMonth % 12) + 12) % 12
  return { year, month: month + 1 }
}

function dayOfMonth(date: string): number {
  return Number(date.slice(-2))
}

/**
 * requirements.md 11.1節・11.4節の月間カレンダーUI（TASK-052、TASK-055で日付セル選択時の
 * 詳細表示を追加）。日付をキーとした週開始位置の整列（曜日グリッド）は要件上必須ではないため
 * 対象外とし、1マス1日のシンプルな並びで表示する。日付セルのクリックは、その日の日次記録
 * ノートを開く操作（TASK-051の`ensureDailyNote`）と、その日の変更ファイル・更新TASK一覧の
 * 表示（TASK-055）を兼ねる。ホバーでの表示切替は対象外とした（未解決事項参照）。
 */
export function MonthlyCalendarView(props: MonthlyCalendarViewProps): JSX.Element {
  const [yearMonth, setYearMonth] = useState<YearMonth>(currentYearMonth)
  const [days, setDays] = useState<readonly DaySummary[]>([])
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      setError(null)
      const result = await window.resqra.task.getMonthlySummary({
        rootPath: props.rootPath,
        projectId: props.projectId,
        year: yearMonth.year,
        month: yearMonth.month
      })
      if (cancelled) return
      if (!result.ok) {
        setError(result.error.message)
        setDays([])
        return
      }
      setDays(result.data.days)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.projectId, yearMonth])

  async function handleCellClick(date: string): Promise<void> {
    setSelectedDate(date)
    const result = await window.resqra.fs.ensureDailyNote({ rootPath: props.rootPath, date })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    props.onOpenNote?.(props.rootPath, result.data.relativePath)
  }

  const selectedDay = days.find((day) => day.date === selectedDate) ?? null

  return (
    <div data-testid="monthly-calendar-view">
      <div data-testid="monthly-calendar-header">
        <button
          type="button"
          onClick={() => setYearMonth((current) => shiftYearMonth(current, -1))}
        >
          前月
        </button>
        <span data-testid="monthly-calendar-label">
          {yearMonth.year}年{yearMonth.month}月
        </span>
        <button type="button" onClick={() => setYearMonth((current) => shiftYearMonth(current, 1))}>
          翌月
        </button>
      </div>
      {error && <div data-testid="monthly-calendar-error">{error}</div>}
      <div data-testid="monthly-calendar-grid">
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            data-testid="monthly-calendar-cell"
            data-date={day.date}
            aria-pressed={day.date === selectedDate}
            onClick={() => void handleCellClick(day.date)}
          >
            <span>{dayOfMonth(day.date)}</span>
            {day.completedTaskCount > 0 && <span>完了{day.completedTaskCount}</span>}
            {day.checkpointCount > 0 && <span>CP{day.checkpointCount}</span>}
            {day.hasDueTask && <span data-testid="monthly-calendar-due-marker">期限</span>}
          </button>
        ))}
      </div>
      {selectedDay && (
        <div data-testid="monthly-calendar-detail">
          <h4>{selectedDay.date}</h4>
          {selectedDay.changedFileNames.length === 0 &&
          selectedDay.updatedTaskTitles.length === 0 ? (
            <p data-testid="monthly-calendar-detail-empty">活動なし</p>
          ) : (
            <>
              {selectedDay.changedFileNames.length > 0 && (
                <ul data-testid="monthly-calendar-changed-files">
                  {selectedDay.changedFileNames.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              )}
              {selectedDay.updatedTaskTitles.length > 0 && (
                <ul data-testid="monthly-calendar-updated-tasks">
                  {selectedDay.updatedTaskTitles.map((title) => (
                    <li key={title}>{title}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
