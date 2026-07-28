import path from 'node:path'
import type { HistoryDb } from '../db/history-db'
import { rebuildTaskIndex } from '../task/task-index'
import { listCheckpoints, getCheckpointDetail } from '../history/query'

export interface DailySummaryEntry {
  readonly date: string
  readonly completedTaskCount: number
  readonly checkpointCount: number
  readonly hasDueTask: boolean
  /** TASK-055: その日のチェックポイントで変更されたファイルの相対パス一覧（重複排除済み）。 */
  readonly changedFileNames: readonly string[]
  /** TASK-055: その日`updatedAt`が更新されたTASKのタイトル一覧（状態を問わない）。 */
  readonly updatedTaskTitles: readonly string[]
}

export interface MonthlySummary {
  readonly year: number
  readonly month: number
  readonly days: readonly DailySummaryEntry[]
}

function toDateKey(isoString: string): string {
  return isoString.slice(0, 10)
}

/** `Date(year, month, 0)`は前月最終日を指すため、`month`（1〜12）に対する末日の日数を返す。 */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

/**
 * requirements.md 11.1節・11.4節の月間カレンダー集計（TASK-052、TASK-055で詳細フィールドを追加）。
 * TASK-031の`rebuildTaskIndex`とTASK-043の`listCheckpoints`/`getCheckpointDetail`を再利用し、
 * 指定した年月の全日について、完了TASK数・チェックポイント数・期限TASKの有無・変更ファイル
 * 一覧・更新TASKタイトル一覧を集計する。データがない日も含め、月の全日数分のエントリを返す
 * （UIが月間グリッドとして1マス1日を表示するため）。作業時間・会議の有無・週次レビュー有無、
 * アプリ内タイマー・手動入力による実績は依存機能未実装のため対象外（今回行わないこと節）。
 */
export async function buildMonthlySummary(
  rootPath: string,
  db: HistoryDb,
  projectId: string,
  year: number,
  month: number
): Promise<MonthlySummary> {
  const taskEntries = await rebuildTaskIndex(db, path.join(rootPath, 'tasks'))
  const checkpoints = listCheckpoints(db, projectId)
  const totalDays = daysInMonth(year, month)
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`

  const days: DailySummaryEntry[] = []
  for (let day = 1; day <= totalDays; day++) {
    const date = `${monthPrefix}-${String(day).padStart(2, '0')}`

    const completedTaskCount = taskEntries.filter(
      (entry) => entry.status === 'done' && toDateKey(entry.updatedAt) === date
    ).length
    const updatedTaskTitles = taskEntries
      .filter((entry) => toDateKey(entry.updatedAt) === date)
      .map((entry) => entry.title)
    const hasDueTask = taskEntries.some((entry) => entry.dueDate === date)
    const dayCheckpoints = checkpoints.filter(
      (checkpoint) => toDateKey(checkpoint.createdAt) === date
    )

    const changedFileNameSet = new Set<string>()
    for (const checkpoint of dayCheckpoints) {
      const detail = getCheckpointDetail(db, checkpoint.id)
      for (const file of detail?.files ?? []) {
        changedFileNameSet.add(file.filePath)
      }
    }

    days.push({
      date,
      completedTaskCount,
      checkpointCount: dayCheckpoints.length,
      hasDueTask,
      changedFileNames: Array.from(changedFileNameSet),
      updatedTaskTitles
    })
  }

  return { year, month, days }
}
