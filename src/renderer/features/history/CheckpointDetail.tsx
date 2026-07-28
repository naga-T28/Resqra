import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { GetCheckpointDetailResponse } from '../../../shared/ipc-contract/channels/checkpoint'
import { RestoreConfirmDialog } from './RestoreConfirmDialog'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface CheckpointDetailProps {
  readonly rootPath: string
  readonly projectId: string
  readonly checkpointId: string
  /** 単一ファイル復元（TASK-062）が成功した際、呼び出し元（履歴一覧）へ再取得を促す。 */
  readonly onRestored?: () => void
}

/**
 * requirements.md 15.5節のチェックポイント詳細表示（TASK-043）。変更ファイル一覧から
 * 任意のファイルを選ぶと、そのチェックポイント時点の内容を読み取り専用で表示する。
 * requirements.md 15.6節・AC-009の単一ファイル復元（TASK-062）: 各ファイル項目に
 * 「このファイルを復元」操作を追加し、`RestoreConfirmDialog`で差分確認・承認を経てから
 * 復元IPCを呼び出す。
 */
export function CheckpointDetail(props: CheckpointDetailProps): JSX.Element {
  const [detail, setDetail] = useState<GetCheckpointDetailResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState<string | null>(null)
  const [restoringFilePath, setRestoringFilePath] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      setDetail(null)
      setErrorMessage(null)
      setSelectedFilePath(null)
      setFileContent(null)

      const result = await window.resqra.checkpoint.getDetail({
        rootPath: props.rootPath,
        checkpointId: props.checkpointId
      })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setDetail(result.data)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.checkpointId])

  async function handleSelectFile(filePath: string): Promise<void> {
    setSelectedFilePath(filePath)
    setFileContent(null)
    const result = await window.resqra.checkpoint.readFile({
      rootPath: props.rootPath,
      checkpointId: props.checkpointId,
      filePath
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setFileContent(result.data.content)
  }

  if (errorMessage && !detail) {
    return <p role="alert">{errorMessage}</p>
  }
  if (!detail) {
    return <p>読み込み中...</p>
  }

  return (
    <div data-testid="checkpoint-detail">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <p data-testid="checkpoint-detail-title">{detail.title}</p>
      <p data-testid="checkpoint-detail-created-at">{detail.createdAt}</p>
      <p data-testid="checkpoint-detail-lines">
        +{detail.addedLines}/-{detail.deletedLines}
      </p>
      <ul data-testid="checkpoint-detail-files">
        {detail.files.map((file) => (
          <li key={file.filePath} data-testid="checkpoint-detail-file-entry">
            <button type="button" onClick={() => void handleSelectFile(file.filePath)}>
              {file.filePath}
            </button>{' '}
            <button
              type="button"
              data-testid="checkpoint-detail-restore-button"
              onClick={() => setRestoringFilePath(file.filePath)}
            >
              このファイルを復元
            </button>
          </li>
        ))}
      </ul>
      {selectedFilePath && fileContent !== null && (
        <pre data-testid="checkpoint-detail-file-content">{fileContent}</pre>
      )}
      {restoringFilePath && (
        <div data-testid="restore-confirm-overlay">
          <RestoreConfirmDialog
            rootPath={props.rootPath}
            projectId={props.projectId}
            checkpointId={props.checkpointId}
            filePath={restoringFilePath}
            onRestored={() => props.onRestored?.()}
            onClose={() => setRestoringFilePath(null)}
          />
        </div>
      )}
    </div>
  )
}
