import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { RestorePreviewResponse } from '../../../shared/ipc-contract/channels/restore'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface RestoreConfirmDialogProps {
  readonly rootPath: string
  readonly projectId: string
  readonly checkpointId: string
  readonly filePath: string
  readonly onRestored: () => void
  readonly onClose: () => void
}

/**
 * requirements.md 15.6節・AC-009の単一ファイル復元確認ダイアログ（TASK-062）。
 * `restore:preview`で現在の内容とチェックポイント時点の内容の差分を表示し、
 * 明示的な承認後にのみ`restore:apply-single-file`を呼び出す。
 */
export function RestoreConfirmDialog(props: RestoreConfirmDialogProps): JSX.Element {
  const [diff, setDiff] = useState<RestorePreviewResponse['diff'] | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'restoring' | 'restored'>('loading')

  useEffect(() => {
    let cancelled = false

    async function loadPreview(): Promise<void> {
      setStatus('loading')
      setErrorMessage(null)
      const result = await window.resqra.restore.preview({
        rootPath: props.rootPath,
        checkpointId: props.checkpointId,
        filePath: props.filePath
      })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setDiff(result.data.diff)
      setStatus('ready')
    }

    void loadPreview()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.checkpointId, props.filePath])

  async function handleRestore(): Promise<void> {
    setStatus('restoring')
    setErrorMessage(null)
    const result = await window.resqra.restore.applySingleFile({
      rootPath: props.rootPath,
      projectId: props.projectId,
      checkpointId: props.checkpointId,
      filePath: props.filePath
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      setStatus('ready')
      return
    }
    setStatus('restored')
    props.onRestored()
  }

  return (
    <div data-testid="restore-confirm-dialog">
      <p data-testid="restore-confirm-file-path">{props.filePath}</p>
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {status === 'loading' && <p>差分を読み込み中...</p>}
      {diff && diff.kind === 'text' && (
        <ul data-testid="restore-confirm-diff">
          {diff.lines
            .filter((line) => line.type !== 'unchanged')
            .map((line, index) => (
              <li key={index} data-diff-line-type={line.type}>
                {line.type === 'added' ? '+' : '-'} {line.content}
              </li>
            ))}
        </ul>
      )}
      {diff && diff.kind === 'binary' && <p>バイナリファイルのため差分は表示できません。</p>}
      {status === 'ready' && (
        <button
          type="button"
          data-testid="restore-confirm-execute"
          onClick={() => void handleRestore()}
        >
          復元する
        </button>
      )}
      {status === 'restored' && <p data-testid="restore-confirm-success">復元しました</p>}
      <button type="button" onClick={props.onClose}>
        閉じる
      </button>
    </div>
  )
}
