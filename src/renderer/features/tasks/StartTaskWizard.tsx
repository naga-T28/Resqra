import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { GetTaskStartContextResponse } from '../../../shared/ipc-contract/channels/task'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface StartTaskWizardProps {
  readonly rootPath: string
  readonly taskId: string
  /** TASK状態変更後に呼ばれる。呼び出し側でTASK一覧（TASK-031）を再取得する。 */
  readonly onStarted?: () => void
}

/**
 * requirements.md 10.5節・AC-003のTASK開始フロー。AGENTS.md/PROGRESS.md/ROADMAP.md/
 * DECISIONS.md/対象TASKの内容とAIコンテキスト候補を表示し、承認後にのみ
 * `task:start`を呼び出してTASK状態を`in_progress`へ変更する。
 */
export function StartTaskWizard(props: StartTaskWizardProps): JSX.Element {
  const [context, setContext] = useState<GetTaskStartContextResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [started, setStarted] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      setContext(null)
      setErrorMessage(null)
      setStarted(false)

      const result = await window.resqra.task.getStartContext({
        rootPath: props.rootPath,
        taskId: props.taskId
      })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setContext(result.data)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.taskId])

  async function handleApprove(): Promise<void> {
    const result = await window.resqra.task.start({ rootPath: props.rootPath, taskId: props.taskId })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setStarted(true)
    props.onStarted?.()
  }

  if (errorMessage && !context) {
    return <p role="alert">{errorMessage}</p>
  }
  if (!context) {
    return <p>読み込み中...</p>
  }

  return (
    <div data-testid="start-task-wizard">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {started && <p data-testid="start-task-started-message">TASKを開始しました</p>}
      <section data-testid="start-task-agents">
        <h3>AGENTS.md</h3>
        <pre>{context.agentsMd}</pre>
      </section>
      <section data-testid="start-task-progress">
        <h3>PROGRESS.md</h3>
        <pre>{context.progressMd}</pre>
      </section>
      <section data-testid="start-task-roadmap">
        <h3>ROADMAP.md</h3>
        <pre>{context.roadmapMd}</pre>
      </section>
      <section data-testid="start-task-decisions">
        <h3>DECISIONS.md</h3>
        <pre>{context.decisionsMd}</pre>
      </section>
      <section data-testid="start-task-task-content">
        <h3>{props.taskId}</h3>
        <pre>{context.taskContent}</pre>
      </section>
      <section data-testid="start-task-context-candidates">
        <h3>AIへ渡すコンテキスト候補</h3>
        <ul>
          {context.contextFileCandidates.map((candidate) => (
            <li key={candidate}>{candidate}</li>
          ))}
        </ul>
      </section>
      <button type="button" onClick={() => void handleApprove()} disabled={started}>
        承認してTASKを開始
      </button>
    </div>
  )
}
