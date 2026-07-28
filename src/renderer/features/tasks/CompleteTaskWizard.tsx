import { useEffect, useMemo, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { PreviewCheckpointChangesResponse } from '../../../shared/ipc-contract/channels/checkpoint'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface CompleteTaskWizardProps {
  readonly rootPath: string
  readonly projectId: string
  readonly taskId: string
  /** TASK-017の変更検知結果を蓄積した、チェックポイント作成対象の変更ファイル一覧。呼び出し側が渡す。 */
  readonly changedRelativePaths: readonly string[]
  /** TASK完了後に呼ばれる。呼び出し側でTASK一覧を再取得する想定。 */
  readonly onCompleted?: () => void
}

interface ChecklistItem {
  readonly text: string
  readonly checked: boolean
}

const COMPLETION_SECTION_PATTERN = /## 完了条件\n([\s\S]*?)(?:\n## |$)/
const CHECKLIST_LINE_PATTERN = /^-\s*\[([ xX])\]\s*(.*)$/

/** TASKファイル本文の「## 完了条件」節から`- [ ]`/`- [x]`のチェックリストを抽出する。 */
function extractCompletionChecklist(taskContent: string): readonly ChecklistItem[] {
  const sectionMatch = COMPLETION_SECTION_PATTERN.exec(taskContent)
  if (!sectionMatch) {
    return []
  }
  const items: ChecklistItem[] = []
  for (const line of sectionMatch[1].split('\n')) {
    const lineMatch = CHECKLIST_LINE_PATTERN.exec(line.trim())
    if (!lineMatch) {
      continue
    }
    items.push({ checked: lineMatch[1].toLowerCase() === 'x', text: lineMatch[2].trim() })
  }
  return items
}

/**
 * requirements.md 10.6節のTASK完了フロー（TASK-044）。対象TASKの完了条件チェック
 * リスト表示、未解決事項・次TASK案・テスト結果の記入欄、変更ファイル差分プレビュー
 * （TASK-039の`previewCheckpointChanges`を再利用）、チェックポイント作成要否の確認
 * （TASK-039の`createCheckpoint`を呼び出すのみ）を経て、承認後にTASK状態を`done`へ
 * 変更する。
 */
export function CompleteTaskWizard(props: CompleteTaskWizardProps): JSX.Element {
  const [taskContent, setTaskContent] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewCheckpointChangesResponse | null>(null)
  const [unresolvedNotes, setUnresolvedNotes] = useState('')
  const [nextTaskNotes, setNextTaskNotes] = useState('')
  const [testResultNotes, setTestResultNotes] = useState('')
  const [incompleteReason, setIncompleteReason] = useState('')
  const [shouldCreateCheckpoint, setShouldCreateCheckpoint] = useState(false)
  const [checkpointTitle, setCheckpointTitle] = useState('')
  const [checkpointDescription, setCheckpointDescription] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      setTaskContent(null)
      setErrorMessage(null)
      setCompleted(false)

      const contextResult = await window.resqra.task.getStartContext({
        rootPath: props.rootPath,
        taskId: props.taskId
      })
      if (cancelled) return
      if (!contextResult.ok) {
        setErrorMessage(contextResult.error.message)
        return
      }
      setTaskContent(contextResult.data.taskContent)

      const previewResult = await window.resqra.checkpoint.previewChanges({
        rootPath: props.rootPath,
        projectId: props.projectId,
        changedRelativePaths: [...props.changedRelativePaths]
      })
      if (cancelled) return
      if (previewResult.ok) {
        setPreview(previewResult.data)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.projectId, props.taskId, props.changedRelativePaths])

  const checklist = useMemo(
    () => (taskContent ? extractCompletionChecklist(taskContent) : []),
    [taskContent]
  )
  const allChecklistItemsComplete = checklist.length > 0 && checklist.every((item) => item.checked)
  const canComplete = allChecklistItemsComplete || incompleteReason.trim().length > 0

  async function handleComplete(): Promise<void> {
    if (!canComplete) {
      return
    }

    if (shouldCreateCheckpoint) {
      if (!checkpointTitle) {
        setErrorMessage('チェックポイント名を入力してください')
        return
      }
      const createResult = await window.resqra.checkpoint.create({
        rootPath: props.rootPath,
        projectId: props.projectId,
        title: checkpointTitle,
        description: checkpointDescription,
        type: 'task_complete',
        taskId: props.taskId,
        researchSessionId: null,
        createdBy: 'user',
        changedRelativePaths: [...props.changedRelativePaths]
      })
      if (!createResult.ok) {
        setErrorMessage(createResult.error.message)
        return
      }
    }

    const completeResult = await window.resqra.task.complete({
      rootPath: props.rootPath,
      taskId: props.taskId
    })
    if (!completeResult.ok) {
      setErrorMessage(completeResult.error.message)
      return
    }

    setErrorMessage(null)
    setCompleted(true)
    props.onCompleted?.()
  }

  if (errorMessage && !taskContent) {
    return <p role="alert">{errorMessage}</p>
  }
  if (!taskContent) {
    return <p>読み込み中...</p>
  }

  return (
    <div data-testid="complete-task-wizard">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {completed && <p data-testid="complete-task-completed-message">TASKを完了しました</p>}

      <section data-testid="complete-task-checklist">
        <h3>完了条件チェックリスト</h3>
        <ul>
          {checklist.map((item, index) => (
            <li key={index} data-testid="complete-task-checklist-item" data-checked={item.checked}>
              [{item.checked ? 'x' : ' '}] {item.text}
            </li>
          ))}
        </ul>
      </section>

      {!allChecklistItemsComplete && (
        <label>
          未達理由（完了条件を満たしていない場合は必須）
          <input
            data-testid="complete-task-incomplete-reason"
            type="text"
            value={incompleteReason}
            onChange={(event) => setIncompleteReason(event.target.value)}
          />
        </label>
      )}

      <label>
        未解決事項
        <textarea
          data-testid="complete-task-unresolved-notes"
          value={unresolvedNotes}
          onChange={(event) => setUnresolvedNotes(event.target.value)}
        />
      </label>
      <label>
        次TASK案
        <textarea
          data-testid="complete-task-next-task-notes"
          value={nextTaskNotes}
          onChange={(event) => setNextTaskNotes(event.target.value)}
        />
      </label>
      <label>
        テスト結果
        <textarea
          data-testid="complete-task-test-result-notes"
          value={testResultNotes}
          onChange={(event) => setTestResultNotes(event.target.value)}
        />
      </label>

      {preview && (
        <section data-testid="complete-task-diff-preview">
          <h3>変更ファイル</h3>
          <ul>
            {preview.files.map((file) => (
              <li key={file.relativePath}>
                {file.relativePath}（+{file.addedLines}/-{file.deletedLines}）
              </li>
            ))}
          </ul>
        </section>
      )}

      <label>
        <input
          type="checkbox"
          data-testid="complete-task-create-checkpoint-toggle"
          checked={shouldCreateCheckpoint}
          onChange={(event) => setShouldCreateCheckpoint(event.target.checked)}
        />
        チェックポイントを作成する
      </label>
      {shouldCreateCheckpoint && (
        <div data-testid="complete-task-checkpoint-fields">
          <label>
            チェックポイント名
            <input
              data-testid="complete-task-checkpoint-title"
              type="text"
              value={checkpointTitle}
              onChange={(event) => setCheckpointTitle(event.target.value)}
            />
          </label>
          <label>
            説明
            <input
              data-testid="complete-task-checkpoint-description"
              type="text"
              value={checkpointDescription}
              onChange={(event) => setCheckpointDescription(event.target.value)}
            />
          </label>
        </div>
      )}

      <button
        type="button"
        onClick={() => void handleComplete()}
        disabled={!canComplete || completed}
      >
        完了する
      </button>
    </div>
  )
}
