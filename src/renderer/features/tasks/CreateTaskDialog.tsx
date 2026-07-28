import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface CreateTaskDialogProps {
  readonly rootPath: string
  /** 作成成功後に呼ばれる。呼び出し側でTASK一覧（TASK-031）を再取得する。 */
  readonly onCreated?: (relativePath: string) => void
}

function toSlug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * requirements.md 10.4節のTASK作成フロー。マウント時に次の連番ID（TASK-023の
 * `suggestNextTaskId`をMain側で呼び出した結果）を取得し、保存前に作成予定の
 * ファイルパスをプレビュー表示する。
 */
export function CreateTaskDialog(props: CreateTaskDialogProps): JSX.Element {
  const [suggestedId, setSuggestedId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [createdRelativePath, setCreatedRelativePath] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      const result = await window.resqra.task.suggestId({ rootPath: props.rootPath })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setSuggestedId(result.data.suggestedId)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath])

  function handleTitleChange(value: string): void {
    setTitle(value)
    if (!slugEdited) {
      setSlug(toSlug(value))
    }
  }

  function handleSlugChange(value: string): void {
    setSlugEdited(true)
    setSlug(value)
  }

  const previewRelativePath = suggestedId && slug ? `tasks/${suggestedId}-${slug}.md` : null

  async function handleCreate(): Promise<void> {
    if (!suggestedId || !title || !slug) {
      return
    }
    const result = await window.resqra.task.create({
      rootPath: props.rootPath,
      id: suggestedId,
      title,
      slug
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setCreatedRelativePath(result.data.relativePath)
    props.onCreated?.(result.data.relativePath)
  }

  return (
    <div data-testid="create-task-dialog">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {createdRelativePath && (
        <p data-testid="create-task-success">{createdRelativePath} を作成しました</p>
      )}
      <p data-testid="create-task-suggested-id">{suggestedId ?? '読み込み中...'}</p>
      <label>
        タイトル
        <input
          data-testid="create-task-title"
          type="text"
          value={title}
          onChange={(event) => handleTitleChange(event.target.value)}
        />
      </label>
      <label>
        スラッグ
        <input
          data-testid="create-task-slug"
          type="text"
          value={slug}
          onChange={(event) => handleSlugChange(event.target.value)}
        />
      </label>
      {previewRelativePath && <p data-testid="create-task-preview-path">{previewRelativePath}</p>}
      <button
        type="button"
        onClick={() => void handleCreate()}
        disabled={!suggestedId || !title || !slug}
      >
        作成
      </button>
    </div>
  )
}
