import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { HistoryDb } from '../db/history-db'
import { rebuildTaskIndex, type TaskIndexEntry } from '../task/task-index'
import { listCheckpoints } from '../history/query'

export interface TaskStatusCounts {
  readonly done: number
  readonly inProgress: number
  readonly backlog: number
}

export interface DashboardSummary {
  readonly currentPhase: string | null
  readonly currentTaskIds: readonly string[]
  readonly taskCounts: TaskStatusCounts
  readonly unresolvedIssues: string | null
  readonly nextTasks: string | null
  readonly recentDecisions: readonly string[]
  readonly lastResearchAt: string | null
}

const DECISION_HEADING_PATTERN = /^##\s+(.+?)\s*$/gm
const DEFAULT_RECENT_DECISIONS_LIMIT = 5
const HEADING_LINE_PATTERN = /^#{1,2}\s/

/**
 * requirements.md 9.3節のMarkdown互換性方針に沿い、`## <heading>`見出し配下の本文を
 * 次の見出し（`#`または`##`）の手前まで抽出する。見出しが存在しない場合はnullを返し、
 * 例外にはしない（フェールソフト設計、実装方針節参照）。
 */
export function extractHeadingSection(content: string, heading: string): string | null {
  const escapedHeading = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const headingLinePattern = new RegExp(`^##\\s+${escapedHeading}\\s*$`)
  const lines = content.split(/\r?\n/)

  const headingIndex = lines.findIndex((line) => headingLinePattern.test(line))
  if (headingIndex === -1) {
    return null
  }

  let endIndex = headingIndex + 1
  while (endIndex < lines.length && !HEADING_LINE_PATTERN.test(lines[endIndex])) {
    endIndex += 1
  }

  const body = lines
    .slice(headingIndex + 1, endIndex)
    .join('\n')
    .trim()
  return body.length > 0 ? body : null
}

/**
 * `DECISIONS.md`の見出し単位（`## <日付: 決定事項>`）の先頭数件を抽出する。
 * ファイルが存在しない・見出しがない場合は空配列を返す（例外にしない）。
 */
export function extractDecisionHeadings(
  content: string,
  limit: number = DEFAULT_RECENT_DECISIONS_LIMIT
): readonly string[] {
  const headings: string[] = []
  for (const match of content.matchAll(DECISION_HEADING_PATTERN)) {
    headings.push(match[1])
    if (headings.length >= limit) {
      break
    }
  }
  return headings
}

/** `task_index`エントリからTASK-053受け入れ基準の3区分件数を集計する純粋関数。 */
export function countTaskStatuses(entries: readonly TaskIndexEntry[]): TaskStatusCounts {
  let done = 0
  let inProgress = 0
  let backlog = 0
  for (const entry of entries) {
    if (entry.status === 'done') {
      done += 1
    } else if (entry.status === 'in_progress') {
      inProgress += 1
    } else {
      backlog += 1
    }
  }
  return { done, inProgress, backlog }
}

async function readTextFileOrEmpty(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, 'utf-8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return ''
    }
    throw error
  }
}

/**
 * requirements.md 9.1〜9.3節のダッシュボード集計ロジック（TASK-053）。
 * `PROGRESS.md`/`DECISIONS.md`/`tasks/`/チェックポイントから、UI表示（TASK-054）用の
 * 集計結果を組み立てる。「今週の進捗」「作業時間」「未記録のファイル変更」は
 * 依存機能未実装のため対象外とする（今回行わないこと節）。
 */
export async function buildDashboardSummary(
  rootPath: string,
  projectId: string,
  db: HistoryDb
): Promise<DashboardSummary> {
  const [progressMd, decisionsMd, taskEntries] = await Promise.all([
    readTextFileOrEmpty(path.join(rootPath, 'PROGRESS.md')),
    readTextFileOrEmpty(path.join(rootPath, 'DECISIONS.md')),
    rebuildTaskIndex(db, path.join(rootPath, 'tasks'))
  ])

  const checkpoints = listCheckpoints(db, projectId)

  return {
    currentPhase: extractHeadingSection(progressMd, '現在のフェーズ'),
    currentTaskIds: taskEntries
      .filter((entry) => entry.status === 'in_progress')
      .map((entry) => entry.taskId),
    taskCounts: countTaskStatuses(taskEntries),
    unresolvedIssues: extractHeadingSection(progressMd, '未解決事項'),
    nextTasks: extractHeadingSection(progressMd, '次に実行可能なTASK'),
    recentDecisions: extractDecisionHeadings(decisionsMd),
    lastResearchAt: checkpoints.length > 0 ? checkpoints[0].createdAt : null
  }
}
