import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { PreviewCheckpointChangesResponse } from '../../../shared/ipc-contract/channels/checkpoint'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface CreateCheckpointDialogProps {
  readonly rootPath: string
  readonly projectId: string
  /** TASK-017の変更検知結果を蓄積した、前回チェックポイント以降の変更ファイル一覧。呼び出し側が渡す。 */
  readonly changedRelativePaths: readonly string[]
  /** 作成成功後に呼ばれる。呼び出し側で履歴一覧を再取得する想定。 */
  readonly onCreated?: (checkpointId: string) => void
}

/**
 * requirements.md 15.4節・AC-008の手動チェックポイント作成フロー。マウント時に
 * `checkpoint:preview-changes`で対象ファイルと差分行数を取得して表示し、
 * 変更がない場合は作成を抑止する。AIによる名前・説明提案は本タスクではスタブ。
 */
export function CreateCheckpointDialog(props: CreateCheckpointDialogProps): JSX.Element {
  const [preview, setPreview] = useState<PreviewCheckpointChangesResponse | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [createdCheckpointId, setCreatedCheckpointId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      const result = await window.resqra.checkpoint.previewChanges({
        rootPath: props.rootPath,
        projectId: props.projectId,
        changedRelativePaths: [...props.changedRelativePaths]
      })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setPreview(result.data)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath, props.projectId, props.changedRelativePaths])

  async function handleCreate(): Promise<void> {
    if (!preview?.hasChanges || !title) {
      return
    }
    const result = await window.resqra.checkpoint.create({
      rootPath: props.rootPath,
      projectId: props.projectId,
      title,
      description,
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: [...props.changedRelativePaths]
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setCreatedCheckpointId(result.data.checkpointId)
    props.onCreated?.(result.data.checkpointId)
  }

  return (
    <div data-testid="create-checkpoint-dialog">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {createdCheckpointId && (
        <p data-testid="create-checkpoint-success">
          チェックポイント {createdCheckpointId} を作成しました
        </p>
      )}
      {preview && !preview.hasChanges && (
        <p data-testid="create-checkpoint-no-changes">変更ファイルがないため作成できません</p>
      )}
      <ul data-testid="create-checkpoint-file-list">
        {preview?.files.map((file) => (
          <li key={file.relativePath}>
            {file.relativePath}（{file.changeType}, +{file.addedLines}/-{file.deletedLines}）
          </li>
        ))}
      </ul>
      <label>
        名前
        <input
          data-testid="create-checkpoint-title"
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label>
        説明
        <input
          data-testid="create-checkpoint-description"
          type="text"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <button
        type="button"
        onClick={() => void handleCreate()}
        disabled={!preview?.hasChanges || !title}
      >
        チェックポイントを作成
      </button>
    </div>
  )
}
