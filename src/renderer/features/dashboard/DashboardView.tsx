import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import { useProjectContext } from '../../app/ProjectContext'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

interface DashboardSummaryState {
  readonly currentPhase: string | null
  readonly taskCounts: {
    readonly done: number
    readonly inProgress: number
    readonly backlog: number
  }
  readonly recentDecisions: readonly string[]
  readonly lastResearchAt: string | null
}

/**
 * requirements.md 9.1節の研究ダッシュボード表示（TASK-054）。TASK-053の集計結果
 * （`task:get-dashboard-summary`）を表示するだけのプレゼンテーショナルコンポーネントで、
 * `TaskPanel.tsx`・`HistoryList.tsx`と同様にプロジェクト切替時の再取得・エラー表示を行う。
 * TASK-053が算出しない項目（今週の進捗・作業時間・未記録のファイル変更）や、ダッシュボード
 * からの直接操作は対象外（今回行わないこと節）。
 */
export function DashboardView(): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [summary, setSummary] = useState<DashboardSummaryState | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function resolveProject(): Promise<void> {
      setRootPath(null)
      setProjectId(null)
      if (!activeProjectId) {
        return
      }
      const result = await window.resqra.project.list()
      if (cancelled || !result.ok) {
        return
      }
      const project = result.data.projects.find((item) => item.id === activeProjectId)
      if (!project) {
        return
      }
      setRootPath(project.rootPath)
      setProjectId(project.id)
    }

    void resolveProject()
    return () => {
      cancelled = true
    }
  }, [activeProjectId])

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      setSummary(null)
      setErrorMessage(null)
      if (!rootPath || !projectId) {
        return
      }
      const result = await window.resqra.task.getDashboardSummary({ rootPath, projectId })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setSummary(result.data)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [rootPath, projectId])

  return (
    <div data-testid="dashboard-view">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {summary && (
        <>
          <section data-testid="dashboard-current-phase">
            <h3>現在のフェーズ</h3>
            <p>{summary.currentPhase ?? '未記録'}</p>
          </section>
          <section data-testid="dashboard-task-counts">
            <h3>TASK内訳</h3>
            <p data-testid="dashboard-task-count-done">完了: {summary.taskCounts.done}</p>
            <p data-testid="dashboard-task-count-in-progress">
              作業中: {summary.taskCounts.inProgress}
            </p>
            <p data-testid="dashboard-task-count-backlog">未着手: {summary.taskCounts.backlog}</p>
          </section>
          <section data-testid="dashboard-recent-decisions">
            <h3>最近の意思決定</h3>
            {summary.recentDecisions.length === 0 ? (
              <p>記録なし</p>
            ) : (
              <ul>
                {summary.recentDecisions.map((decision) => (
                  <li key={decision}>{decision}</li>
                ))}
              </ul>
            )}
          </section>
          <section data-testid="dashboard-last-research-at">
            <h3>最終研究日時</h3>
            <p>{summary.lastResearchAt ?? '未記録'}</p>
          </section>
        </>
      )}
    </div>
  )
}
