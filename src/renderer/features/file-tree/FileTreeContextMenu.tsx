import { useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { FileTreeEntry } from '../../../shared/ipc-contract/channels/fs'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface FileTreeContextMenuProps {
  readonly rootPath: string
  readonly entry: FileTreeEntry
  /** 作成・名前変更・複製・削除の実行後に呼ばれる。呼び出し側でツリーを再取得する。 */
  readonly onChanged?: () => void
}

function parentRelativePath(relativePath: string): string {
  const lastSlashIndex = relativePath.lastIndexOf('/')
  return lastSlashIndex === -1 ? '' : relativePath.slice(0, lastSlashIndex)
}

function joinRelativePath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name
}

/**
 * requirements.md 8.1節のファイルツリー操作メニュー（作成・名前変更・複製・削除・
 * パスのコピー・OS標準ファイラーで開く・ターミナルで開く〈TASK-034〉）。
 * 名前入力・削除確認はブラウザ標準の`window.prompt`/`window.confirm`を用いる
 * 簡易実装（専用モーダルUIは別タスクの対象）。
 */
export function FileTreeContextMenu(props: FileTreeContextMenuProps): JSX.Element {
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const containingDir =
    props.entry.type === 'directory'
      ? props.entry.relativePath
      : parentRelativePath(props.entry.relativePath)

  async function handleCreate(type: 'file' | 'directory'): Promise<void> {
    const name = window.prompt(type === 'file' ? '新規ファイル名' : '新規フォルダ名')
    if (!name) {
      return
    }
    const result = await window.resqra.fs.createEntry({
      rootPath: props.rootPath,
      relativePath: joinRelativePath(containingDir, name),
      type
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    props.onChanged?.()
  }

  async function handleRename(): Promise<void> {
    const newName = window.prompt('新しい名前', props.entry.name)
    if (!newName || newName === props.entry.name) {
      return
    }
    const result = await window.resqra.fs.renameEntry({
      rootPath: props.rootPath,
      fromRelativePath: props.entry.relativePath,
      toRelativePath: joinRelativePath(parentRelativePath(props.entry.relativePath), newName)
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    props.onChanged?.()
  }

  async function handleDuplicate(): Promise<void> {
    const result = await window.resqra.fs.duplicateEntry({
      rootPath: props.rootPath,
      relativePath: props.entry.relativePath
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    props.onChanged?.()
  }

  async function handleDelete(): Promise<void> {
    if (!window.confirm(`「${props.entry.name}」をゴミ箱へ移動しますか？`)) {
      return
    }
    const result = await window.resqra.fs.deleteEntry({
      rootPath: props.rootPath,
      relativePath: props.entry.relativePath
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    props.onChanged?.()
  }

  async function handleRevealInFileManager(): Promise<void> {
    const result = await window.resqra.fs.revealInFileManager({
      rootPath: props.rootPath,
      relativePath: props.entry.relativePath
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
    }
  }

  async function handleCopyPath(): Promise<void> {
    await navigator.clipboard.writeText(props.entry.relativePath)
  }

  async function handleOpenInTerminal(): Promise<void> {
    const result = await window.resqra.terminal.openExternal({
      rootPath: props.rootPath,
      relativePath: containingDir
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
    }
  }

  return (
    <div data-testid="file-tree-context-menu">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <button type="button" onClick={() => void handleCreate('file')}>
        新規ファイル作成
      </button>
      <button type="button" onClick={() => void handleCreate('directory')}>
        新規フォルダ作成
      </button>
      <button type="button" onClick={() => void handleRename()}>
        名前変更
      </button>
      <button type="button" onClick={() => void handleDuplicate()}>
        複製
      </button>
      <button type="button" onClick={() => void handleDelete()}>
        削除
      </button>
      <button type="button" onClick={() => void handleCopyPath()}>
        パスをコピー
      </button>
      <button type="button" onClick={() => void handleRevealInFileManager()}>
        OS標準ファイラーで開く
      </button>
      <button type="button" onClick={() => void handleOpenInTerminal()}>
        ターミナルで開く
      </button>
    </div>
  )
}
