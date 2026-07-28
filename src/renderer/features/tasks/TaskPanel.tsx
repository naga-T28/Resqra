import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import { useProjectContext } from '../../app/ProjectContext'
import { TaskList } from './TaskList'
import { CreateTaskDialog } from './CreateTaskDialog'
import { StartTaskWizard } from './StartTaskWizard'
import { CompleteTaskWizard } from './CompleteTaskWizard'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

/**
 * requirements.md 5.2節「タスク」タブ（TASK-042）。TASK-031の`TaskList`を表示し、
 * 一覧上のTASKクリックでTASK-038の`StartTaskWizard`を、新規作成ボタンでTASK-037の
 * `CreateTaskDialog`をそれぞれモーダル的に開く。requirements.md 10.6節のTASK完了フロー
 * （TASK-069）: 各TASK項目の「完了する」操作でTASK-044の`CompleteTaskWizard`を開く。
 * TASK-017の`fs:changed`を独立して購読して変更ファイルを蓄積する（TASK-068と同様の方式）。
 */
export function TaskPanel(): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [listVersion, setListVersion] = useState(0)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [startingTaskId, setStartingTaskId] = useState<string | null>(null)
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null)
  const [completingChangedPaths, setCompletingChangedPaths] = useState<readonly string[]>([])
  const [changedPaths, setChangedPaths] = useState<ReadonlySet<string>>(new Set())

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

  // `CompleteTaskWizard`は完了成功時に自身の内部状態で完了メッセージを表示するため、
  // ここではオーバーレイを自動で閉じない（ユーザーが「閉じる」を押すまでメッセージを表示し続ける）。
  function handleTaskCompleted(): void {
    setListVersion((version) => version + 1)
  }

  // 「完了する」操作を選択した時点の変更ファイル一覧を固定して渡す。TASK完了時の
  // Front Matter書換え自体が`fs:changed`を発火させるため、`changedPaths`をそのまま
  // 継続的に`CompleteTaskWizard`へ渡すと、そのpropの変化により内部の再読み込みeffectが
  // 再実行され、表示直後の完了メッセージ（`completed`状態）が意図せず消えてしまう。
  function handleCompleteTask(taskId: string): void {
    setCompletingTaskId(taskId)
    setCompletingChangedPaths([...changedPaths])
  }

  return (
    <div data-testid="task-panel">
      <button type="button" onClick={() => setIsCreateOpen(true)} disabled={!rootPath}>
        新規TASK作成
      </button>
      <TaskList
        key={listVersion}
        onSelectTask={(taskId) => setStartingTaskId(taskId)}
        onCompleteTask={handleCompleteTask}
      />
      {isCreateOpen && rootPath && (
        <div data-testid="create-task-overlay">
          <button type="button" onClick={() => setIsCreateOpen(false)}>
            閉じる
          </button>
          <CreateTaskDialog
            rootPath={rootPath}
            onCreated={() => setListVersion((version) => version + 1)}
          />
        </div>
      )}
      {startingTaskId && rootPath && (
        <div data-testid="start-task-overlay">
          <button type="button" onClick={() => setStartingTaskId(null)}>
            閉じる
          </button>
          <StartTaskWizard
            rootPath={rootPath}
            taskId={startingTaskId}
            onStarted={() => setListVersion((version) => version + 1)}
          />
        </div>
      )}
      {completingTaskId && rootPath && activeProjectId && (
        <div data-testid="complete-task-overlay">
          <button
            type="button"
            onClick={() => {
              setCompletingTaskId(null)
              setChangedPaths(new Set())
            }}
          >
            閉じる
          </button>
          <CompleteTaskWizard
            rootPath={rootPath}
            projectId={activeProjectId}
            taskId={completingTaskId}
            changedRelativePaths={completingChangedPaths}
            onCompleted={handleTaskCompleted}
          />
        </div>
      )}
    </div>
  )
}
