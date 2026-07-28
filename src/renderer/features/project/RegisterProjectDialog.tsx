import { useState, type FormEvent, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

export interface RegisterProjectDialogProps {
  onRegistered?: (projectId: string) => void
}

/**
 * requirements.md 6.1節のプロジェクト登録フォーム。
 * OSネイティブのフォルダ選択ダイアログ（project:select-root-folder）でrootPathを取得し、
 * project:registerへ送信する。config.jsonへの同期書き込みは行わない（T-PROJ-040で実施）。
 */
export function RegisterProjectDialog(props: RegisterProjectDialogProps): JSX.Element {
  const [name, setName] = useState('')
  const [rootPath, setRootPath] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState('')
  const [defaultAgent, setDefaultAgent] = useState('claude-code-cli')
  const [useBuiltInHistory, setUseBuiltInHistory] = useState(true)
  const [protectedPaths, setProtectedPaths] = useState('')
  const [primaryManagementFilePaths, setPrimaryManagementFilePaths] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSelectFolder(): Promise<void> {
    const result = await window.resqra.project.selectRootFolder()
    if (result.ok && !result.data.canceled && result.data.rootPath) {
      setRootPath(result.data.rootPath)
    }
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setErrorMessage(null)
    setIsSubmitting(true)
    try {
      const result = await window.resqra.project.register({
        name,
        rootPath,
        description: description || undefined,
        color: color || undefined,
        defaultAgent,
        useBuiltInHistory,
        protectedPaths: protectedPaths.trim() ? splitLines(protectedPaths) : undefined,
        primaryManagementFilePaths: primaryManagementFilePaths.trim()
          ? splitLines(primaryManagementFilePaths)
          : undefined
      })
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      props.onRegistered?.(result.data.id)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form data-testid="register-project-dialog" onSubmit={(event) => void handleSubmit(event)}>
      <label>
        プロジェクト名
        <input value={name} onChange={(event) => setName(event.target.value)} required />
      </label>

      <label>
        ルートフォルダ
        <input value={rootPath} onChange={(event) => setRootPath(event.target.value)} required />
      </label>
      <button type="button" onClick={() => void handleSelectFolder()}>
        フォルダを選択
      </button>

      <label>
        説明
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>

      <label>
        アイコンまたは色
        <input value={color} onChange={(event) => setColor(event.target.value)} />
      </label>

      <label>
        既定のAIエージェント
        <input
          value={defaultAgent}
          onChange={(event) => setDefaultAgent(event.target.value)}
          required
        />
      </label>

      <label>
        内蔵履歴管理を利用する
        <input
          type="checkbox"
          checked={useBuiltInHistory}
          onChange={(event) => setUseBuiltInHistory(event.target.checked)}
        />
      </label>

      <label>
        保護対象パス（1行に1つ、省略時は既定候補を提案）
        <textarea
          value={protectedPaths}
          onChange={(event) => setProtectedPaths(event.target.value)}
        />
      </label>

      <label>
        主要管理ファイルのパス（1行に1つ）
        <textarea
          value={primaryManagementFilePaths}
          onChange={(event) => setPrimaryManagementFilePaths(event.target.value)}
        />
      </label>

      {errorMessage && <p role="alert">{errorMessage}</p>}

      <button type="submit" disabled={isSubmitting}>
        登録
      </button>
    </form>
  )
}
