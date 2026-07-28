import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface DiffApprovalPatch {
  readonly relativePath: string
  readonly newContent: string
}

interface FileDiffLine {
  readonly type: 'added' | 'removed' | 'unchanged'
  readonly content: string
}

interface FileDiffEntry {
  readonly relativePath: string
  readonly diff:
    { readonly kind: 'text'; readonly lines: readonly FileDiffLine[] } | { readonly kind: 'binary' }
}

export interface DiffApprovalViewProps {
  readonly rootPath: string
  readonly projectId: string
  readonly taskId: string | null
  readonly patches: readonly DiffApprovalPatch[]
}

/**
 * requirements.md 13.5節・AC-004のAI差分承認UI（TASK-056）。ファイル単位の差分を表示し、
 * 承認して初めて`applyApprovedPatches`（TASK-046）経由で実ファイルへ反映する。
 * 一部承認（ハンク単位）・右AIパネルへの統合は対象外（今回行わないこと節）。
 * MVPのセキュリティ保証対象がAsk Before Editのみのため、常に`mode: 'ask-before-edit'`で
 * IPCを呼び出す。
 */
export function DiffApprovalView(props: DiffApprovalViewProps): JSX.Element {
  const [diffFiles, setDiffFiles] = useState<readonly FileDiffEntry[]>([])
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected'>('pending')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadDiff(): Promise<void> {
      const result = await window.resqra.agent.previewPatchDiff({
        rootPath: props.rootPath,
        patches: [...props.patches]
      })
      if (cancelled || !result.ok) {
        return
      }
      setDiffFiles(result.data.files)
    }

    void loadDiff()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.patches])

  async function handleApprove(): Promise<void> {
    setErrorMessage(null)
    const result = await window.resqra.agent.applyApprovedPatches({
      rootPath: props.rootPath,
      projectId: props.projectId,
      taskId: props.taskId,
      mode: 'ask-before-edit',
      patches: [...props.patches]
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setStatus('approved')
  }

  function handleReject(): void {
    setStatus('rejected')
  }

  return (
    <div data-testid="diff-approval-view">
      {diffFiles.map((file) => (
        <div key={file.relativePath} data-testid="diff-approval-file">
          <h3>{file.relativePath}</h3>
          {file.diff.kind === 'binary' ? (
            <p>バイナリファイルのため差分は表示できません。</p>
          ) : (
            <ul>
              {file.diff.lines
                .filter((line) => line.type !== 'unchanged')
                .map((line, index) => (
                  <li key={index} data-diff-line-type={line.type}>
                    {line.type === 'added' ? '+' : '-'} {line.content}
                  </li>
                ))}
            </ul>
          )}
        </div>
      ))}
      {status === 'pending' && (
        <>
          <button type="button" onClick={() => void handleApprove()}>
            承認
          </button>
          <button type="button" onClick={handleReject}>
            却下
          </button>
        </>
      )}
      {status === 'approved' && <div data-testid="diff-approval-status">承認・適用しました</div>}
      {status === 'rejected' && <div data-testid="diff-approval-status">却下しました</div>}
      {errorMessage && <div data-testid="diff-approval-error">{errorMessage}</div>}
    </div>
  )
}
