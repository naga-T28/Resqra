import { useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface ContextFileListProps {
  readonly rootPath: string
  /** TASK-038の`getTaskStartContext`が返す既定候補（`contextFileCandidates`）。 */
  readonly candidates: readonly string[]
  /** 確定した最終的なコンテキストファイル一覧が変わるたびに呼ばれる。 */
  readonly onChange?: (files: readonly string[]) => void
}

/**
 * requirements.md 13.3節・6.4節のコンテキストファイル確認UI（TASK-045）。既定候補を
 * チェックボックスで除外編集でき、プロジェクト外のパスを追加しようとした場合は
 * `agent:check-context-path` IPCで判定し、警告のうえ明示承認するまで追加しない。
 */
export function ContextFileList(props: ContextFileListProps): JSX.Element {
  const [excludedPaths, setExcludedPaths] = useState<ReadonlySet<string>>(new Set())
  const [approvedAdditionalPaths, setApprovedAdditionalPaths] = useState<readonly string[]>([])
  const [newPathInput, setNewPathInput] = useState('')
  const [pendingOutsideRootPath, setPendingOutsideRootPath] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  function notifyChange(
    nextExcluded: ReadonlySet<string>,
    nextAdditional: readonly string[]
  ): void {
    const included = props.candidates.filter((candidate) => !nextExcluded.has(candidate))
    props.onChange?.([...included, ...nextAdditional])
  }

  function toggleCandidate(candidate: string): void {
    const next = new Set(excludedPaths)
    if (next.has(candidate)) {
      next.delete(candidate)
    } else {
      next.add(candidate)
    }
    setExcludedPaths(next)
    notifyChange(next, approvedAdditionalPaths)
  }

  function addApprovedPath(candidatePath: string): void {
    const next = [...approvedAdditionalPaths, candidatePath]
    setApprovedAdditionalPaths(next)
    setNewPathInput('')
    setPendingOutsideRootPath(null)
    notifyChange(excludedPaths, next)
  }

  async function handleAddPath(): Promise<void> {
    const candidatePath = newPathInput.trim()
    if (!candidatePath) {
      return
    }
    const result = await window.resqra.agent.checkContextPath({
      rootPath: props.rootPath,
      candidatePath
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    if (result.data.isOutsideRoot) {
      setPendingOutsideRootPath(candidatePath)
      return
    }
    addApprovedPath(candidatePath)
  }

  return (
    <div data-testid="context-file-list">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <ul data-testid="context-file-candidate-list">
        {props.candidates.map((candidate) => (
          <li key={candidate} data-testid="context-file-candidate-item">
            <label>
              <input
                type="checkbox"
                checked={!excludedPaths.has(candidate)}
                onChange={() => toggleCandidate(candidate)}
              />
              {candidate}
            </label>
          </li>
        ))}
      </ul>
      <ul data-testid="context-file-additional-list">
        {approvedAdditionalPaths.map((additionalPath) => (
          <li key={additionalPath} data-testid="context-file-additional-item">
            {additionalPath}
          </li>
        ))}
      </ul>
      <input
        data-testid="context-file-new-path"
        type="text"
        value={newPathInput}
        onChange={(event) => setNewPathInput(event.target.value)}
      />
      <button type="button" onClick={() => void handleAddPath()}>
        追加
      </button>
      {pendingOutsideRootPath && (
        <div data-testid="context-file-outside-root-warning">
          <p role="alert">{pendingOutsideRootPath} はプロジェクト外のパスです。追加しますか？</p>
          <button type="button" onClick={() => addApprovedPath(pendingOutsideRootPath)}>
            承認して追加
          </button>
          <button type="button" onClick={() => setPendingOutsideRootPath(null)}>
            キャンセル
          </button>
        </div>
      )}
    </div>
  )
}
