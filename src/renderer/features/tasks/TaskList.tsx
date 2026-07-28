import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { TaskIndexEntryPayload } from '../../../shared/ipc-contract/channels/task'
import { useProjectContext } from '../../app/ProjectContext'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

const TASK_STATUSES = [
  'backlog',
  'ready',
  'in_progress',
  'blocked',
  'review',
  'done',
  'cancelled'
] as const

const STATUS_FILTER_ALL = 'all'

export interface TaskListProps {
  /** 一覧上のTASKをクリックしたときに呼ばれる（TASK-042、開始フローの起動用）。 */
  readonly onSelectTask?: (taskId: string) => void
  /** 「完了する」操作を選択したときに呼ばれる（TASK-069、完了フロー起動用）。 */
  readonly onCompleteTask?: (taskId: string) => void
}

/**
 * requirements.md 10.3節のTASK一覧。`task:list`は呼び出しごとに`tasks/`配下を
 * 再走査して`task_index`を再構築するため（TASK-031）、再読み込みボタンが
 * 手動トリガーとして機能する。
 */
export function TaskList(props: TaskListProps = {}): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [tasks, setTasks] = useState<readonly TaskIndexEntryPayload[]>([])
  const [statusFilter, setStatusFilter] = useState<string>(STATUS_FILTER_ALL)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      setTasks([])
      setErrorMessage(null)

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

      const result = await window.resqra.task.list({ rootPath: project.rootPath })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setTasks(result.data.tasks)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [activeProjectId])

  const filteredTasks =
    statusFilter === STATUS_FILTER_ALL ? tasks : tasks.filter((task) => task.status === statusFilter)

  return (
    <div data-testid="task-list">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <select
        data-testid="task-list-status-filter"
        value={statusFilter}
        onChange={(event) => setStatusFilter(event.target.value)}
      >
        <option value={STATUS_FILTER_ALL}>すべて</option>
        {TASK_STATUSES.map((status) => (
          <option key={status} value={status}>
            {status}
          </option>
        ))}
      </select>
      <ul>
        {filteredTasks.map((task) => (
          <li key={task.taskId} data-testid="task-list-entry" data-status={task.status}>
            <span
              data-testid="task-list-entry-label"
              onClick={() => props.onSelectTask?.(task.taskId)}
            >
              <span>{task.taskId}</span> <span>{task.title}</span> <span>{task.status}</span>
            </span>{' '}
            <button
              type="button"
              data-testid="task-list-complete-button"
              onClick={() => props.onCompleteTask?.(task.taskId)}
            >
              完了する
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
