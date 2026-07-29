import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import { ContextFileList } from './ContextFileList'
import { AgentChatView } from './AgentChatView'
import { DiffApprovalView } from './DiffApprovalView'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface AgentPanelProps {
  readonly rootPath: string
  readonly projectId: string
}

/**
 * requirements.md 5.4節の右AIパネル統合（TASK-067）。`AppShell`の「Right AI Panel」
 * プレースホルダを、選択中プロジェクト情報の表示・コンテキストファイル確認
 * （`ContextFileList`、TASK-045）・チャット（`AgentChatView`、TASK-066）・差分承認
 * （`DiffApprovalView`、TASK-056）を組み合わせた実際のパネルへ置き換える。
 * `TaskPanel`（TASK-042）にはactiveTaskIdに相当する共有状態が存在しないため、
 * TASK選択はTaskPanelと連動させず、本パネル内で独立に候補を保持する
 * （TASKファイルの実装方針に記載の代替案）。エージェントの`edit-proposal`出力
 * （Unified diff文字列）を`DiffApprovalView`が要求する「解決済みの新内容」へ変換する処理は
 * 対象外のため、`DiffApprovalView`へは常に空の`patches`を渡す（今回行わないこと節）。
 * TASK一覧は自動で再取得しない（`TaskPanel`側でのTASK作成を検知する仕組みがないため）。
 * 「TASK一覧を更新」ボタンで明示的に再取得する。
 */
export function AgentPanel(props: AgentPanelProps): JSX.Element {
  const [projectName, setProjectName] = useState('')
  const [defaultAgent, setDefaultAgent] = useState('')
  const [tasks, setTasks] = useState<readonly { taskId: string; title: string }[]>([])
  const [taskListVersion, setTaskListVersion] = useState(0)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [contextFileCandidates, setContextFileCandidates] = useState<readonly string[]>([])
  const [contextFiles, setContextFiles] = useState<readonly string[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadProjectInfo(): Promise<void> {
      const [listResult, configResult] = await Promise.all([
        window.resqra.project.list(),
        window.resqra.project.getConfig({ rootPath: props.rootPath })
      ])
      if (cancelled) return
      if (listResult.ok) {
        const project = listResult.data.projects.find((item) => item.id === props.projectId)
        setProjectName(project?.name ?? '')
      }
      if (configResult.ok) {
        setDefaultAgent(configResult.data.defaultAgent)
      } else {
        setErrorMessage(configResult.error.message)
      }
    }

    void loadProjectInfo()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.projectId])

  useEffect(() => {
    let cancelled = false

    async function loadTasks(): Promise<void> {
      const result = await window.resqra.task.list({ rootPath: props.rootPath })
      if (cancelled || !result.ok) {
        return
      }
      setTasks(result.data.tasks.map((task) => ({ taskId: task.taskId, title: task.title })))
    }

    void loadTasks()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, taskListVersion])

  useEffect(() => {
    let cancelled = false

    async function loadContextCandidates(): Promise<void> {
      setContextFileCandidates([])
      setContextFiles([])
      if (!selectedTaskId) {
        return
      }
      const result = await window.resqra.task.getStartContext({
        rootPath: props.rootPath,
        taskId: selectedTaskId
      })
      if (cancelled || !result.ok) {
        return
      }
      setContextFileCandidates(result.data.contextFileCandidates)
    }

    void loadContextCandidates()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, selectedTaskId])

  return (
    <div data-testid="agent-panel">
      <p data-testid="agent-panel-project-name">{projectName}</p>
      <p data-testid="agent-panel-root-path">{props.rootPath}</p>
      <p data-testid="agent-panel-default-agent">{defaultAgent}</p>
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <label>
        対象TASK
        <select
          data-testid="agent-panel-task-select"
          value={selectedTaskId ?? ''}
          onChange={(event) => setSelectedTaskId(event.target.value || null)}
        >
          <option value="">（未選択）</option>
          {tasks.map((task) => (
            <option key={task.taskId} value={task.taskId}>
              {task.taskId} {task.title}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        data-testid="agent-panel-refresh-tasks"
        onClick={() => setTaskListVersion((version) => version + 1)}
      >
        TASK一覧を更新
      </button>
      <ContextFileList
        rootPath={props.rootPath}
        candidates={contextFileCandidates}
        onChange={setContextFiles}
      />
      <AgentChatView
        rootPath={props.rootPath}
        projectId={props.projectId}
        contextFiles={contextFiles}
      />
      <DiffApprovalView
        rootPath={props.rootPath}
        projectId={props.projectId}
        taskId={selectedTaskId}
        patches={[]}
      />
    </div>
  )
}
