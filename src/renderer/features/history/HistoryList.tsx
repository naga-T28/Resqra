import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { CheckpointListEntryPayload } from '../../../shared/ipc-contract/channels/checkpoint'
import { useProjectContext } from '../../app/ProjectContext'
import { CheckpointDetail } from './CheckpointDetail'
import { CreateCheckpointDialog } from './CreateCheckpointDialog'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

/**
 * requirements.md 15.5節のチェックポイント履歴一覧（TASK-043）。新しい順に表示し、
 * TASK ID・日付での絞り込みに対応する。選択したチェックポイントの詳細は
 * `CheckpointDetail`が表示する。requirements.md 15.4節・AC-008のチェックポイント作成
 * （TASK-068）: TASK-017の`fs:changed`を独立して購読して変更ファイルを蓄積し、
 * `CreateCheckpointDialog`（TASK-039）をオーバーレイ表示する。
 */
export function HistoryList(): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [checkpoints, setCheckpoints] = useState<readonly CheckpointListEntryPayload[]>([])
  const [taskIdFilter, setTaskIdFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string | null>(null)
  const [listVersion, setListVersion] = useState(0)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [changedPaths, setChangedPaths] = useState<ReadonlySet<string>>(new Set())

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
      setCheckpoints([])
      setErrorMessage(null)
      if (!rootPath || !projectId) {
        return
      }
      const result = await window.resqra.checkpoint.list({
        rootPath,
        projectId,
        taskId: taskIdFilter.trim() || undefined,
        date: dateFilter.trim() || undefined
      })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setCheckpoints(result.data.checkpoints)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [rootPath, projectId, taskIdFilter, dateFilter, listVersion])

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

  // `CreateCheckpointDialog`は作成成功時に自身の内部状態で完了メッセージを表示するため、
  // ここではオーバーレイを自動で閉じない（ユーザーが「閉じる」を押すまでメッセージを表示し続ける）。
  // `changedPaths`のリセットも「閉じる」側に委ねる（TASK-069と同様の理由）。
  function handleCheckpointCreated(): void {
    setListVersion((version) => version + 1)
  }

  return (
    <div data-testid="history-list">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <button
        type="button"
        data-testid="history-list-create-checkpoint-button"
        onClick={() => setIsCreateOpen(true)}
        disabled={!rootPath || !projectId}
      >
        チェックポイントを作成
      </button>
      <label>
        TASK ID絞り込み
        <input
          data-testid="history-list-task-filter"
          type="text"
          value={taskIdFilter}
          onChange={(event) => setTaskIdFilter(event.target.value)}
        />
      </label>
      <label>
        日付絞り込み（YYYY-MM-DD）
        <input
          data-testid="history-list-date-filter"
          type="text"
          value={dateFilter}
          onChange={(event) => setDateFilter(event.target.value)}
        />
      </label>
      <ul>
        {checkpoints.map((checkpoint) => (
          <li
            key={checkpoint.id}
            data-testid="history-list-entry"
            onClick={() => setSelectedCheckpointId(checkpoint.id)}
          >
            <span>{checkpoint.title}</span> <span>{checkpoint.createdAt}</span>
          </li>
        ))}
      </ul>
      {rootPath && projectId && selectedCheckpointId && (
        <CheckpointDetail
          rootPath={rootPath}
          projectId={projectId}
          checkpointId={selectedCheckpointId}
          onRestored={handleCheckpointCreated}
        />
      )}
      {isCreateOpen && rootPath && projectId && (
        <div data-testid="create-checkpoint-overlay">
          <button
            type="button"
            onClick={() => {
              setIsCreateOpen(false)
              setChangedPaths(new Set())
            }}
          >
            閉じる
          </button>
          <CreateCheckpointDialog
            rootPath={rootPath}
            projectId={projectId}
            changedRelativePaths={[...changedPaths]}
            onCreated={handleCheckpointCreated}
          />
        </div>
      )}
    </div>
  )
}
