import { useEffect, useRef, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import { MarkdownEditor } from './MarkdownEditor'
import { MarkdownPreview } from './MarkdownPreview'
import { ExternalChangeDialog } from './ExternalChangeDialog'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface SplitViewProps {
  readonly rootPath: string
  readonly relativePath: string
}

type SplitViewMode = 'edit' | 'preview' | 'split'

/**
 * requirements.md 5.3節・8.2節の分割編集・プレビュー（TASK-049）。1つのタブ内で
 * 編集専用・プレビュー専用・分割表示（両方同時表示）を切り替える。編集内容の保持と
 * 再読込防止のため、`MarkdownEditor`はプレビュー専用表示中も`display:none`で
 * マウントし続ける（TASK-041の実装方針を踏襲）。
 *
 * requirements.md 8.5節の外部変更検知（TASK-058）: `fs:changed`のうち自身が表示中の
 * `relativePath`に一致するイベントを受け取ったとき、直前に読み込んだ内容（baseline）と
 * 現在の編集内容が一致していれば未編集とみなし確認なしで再読込し、異なっていれば
 * `ExternalChangeDialog`で再読込/保持を選ばせる。`MarkdownEditor`のkeyを変えて
 * 強制的に再マウントすることで、ディスクからの再読込を実現する（`MarkdownEditor`自体は
 * 変更しない）。
 */
export function SplitView(props: SplitViewProps): JSX.Element {
  const [content, setContent] = useState('')
  const [mode, setMode] = useState<SplitViewMode>('edit')
  const [reloadNonce, setReloadNonce] = useState(0)
  const [showConflictDialog, setShowConflictDialog] = useState(false)
  const contentRef = useRef('')
  const baselineContentRef = useRef('')
  const isNextChangeBaselineRef = useRef(true)

  useEffect(() => {
    isNextChangeBaselineRef.current = true
    setShowConflictDialog(false)
  }, [props.rootPath, props.relativePath, reloadNonce])

  useEffect(() => {
    const unsubscribe = window.resqra.fs.onChanged((event) => {
      if (event.isDirectory || event.relativePath !== props.relativePath) {
        return
      }
      if (contentRef.current === baselineContentRef.current) {
        setReloadNonce((current) => current + 1)
      } else {
        setShowConflictDialog(true)
      }
    })
    return unsubscribe
  }, [props.relativePath])

  function handleContentChange(newContent: string): void {
    contentRef.current = newContent
    setContent(newContent)
    if (isNextChangeBaselineRef.current) {
      baselineContentRef.current = newContent
      isNextChangeBaselineRef.current = false
    }
  }

  function handleReloadExternalChange(): void {
    setShowConflictDialog(false)
    setReloadNonce((current) => current + 1)
  }

  function handleKeepLocalChange(): void {
    setShowConflictDialog(false)
  }

  const showEditor = mode === 'edit' || mode === 'split'
  const showPreview = mode === 'preview' || mode === 'split'

  return (
    <div data-testid="split-view">
      <div data-testid="split-view-mode-toggle">
        <button type="button" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>
          編集
        </button>
        <button type="button" aria-pressed={mode === 'preview'} onClick={() => setMode('preview')}>
          プレビュー
        </button>
        <button type="button" aria-pressed={mode === 'split'} onClick={() => setMode('split')}>
          分割表示
        </button>
      </div>
      {showConflictDialog && (
        <ExternalChangeDialog
          relativePath={props.relativePath}
          onReload={handleReloadExternalChange}
          onKeep={handleKeepLocalChange}
        />
      )}
      <div data-testid="split-view-body" style={{ display: 'flex' }}>
        <div
          data-testid="workspace-editor"
          style={{ display: showEditor ? 'block' : 'none', flex: 1 }}
        >
          <MarkdownEditor
            key={`${props.rootPath}:${props.relativePath}:${reloadNonce}`}
            rootPath={props.rootPath}
            relativePath={props.relativePath}
            onContentChange={handleContentChange}
          />
        </div>
        {showPreview && (
          <div data-testid="workspace-preview" style={{ flex: 1 }}>
            <MarkdownPreview content={content} />
          </div>
        )}
      </div>
    </div>
  )
}
