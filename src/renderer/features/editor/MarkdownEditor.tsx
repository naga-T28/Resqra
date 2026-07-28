import { useEffect, useRef, useState, type JSX } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { markdown } from '@codemirror/lang-markdown'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface MarkdownEditorProps {
  readonly rootPath: string
  readonly relativePath: string
  /** 編集中の内容が変わるたびに呼ばれる（TASK-041、プレビュー表示との連携用）。初期読込直後にも1回呼ばれる。 */
  readonly onContentChange?: (content: string) => void
}

const AUTO_SAVE_DEBOUNCE_MS = 1000

/**
 * requirements.md 8.2節のMarkdown基本編集。TASK-015のファイルツリーで選択された
 * ファイルをCodeMirror 6で表示・編集し、変更をデバウンスして自動保存する。
 * Undo/RedoはCodeMirrorの`basicSetup`が提供する既定のhistory機能をそのまま使う。
 */
export function MarkdownEditor(props: MarkdownEditorProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [isDirty, setIsDirty] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    function scheduleAutoSave(): void {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
      }
      saveTimerRef.current = setTimeout(() => {
        void save()
      }, AUTO_SAVE_DEBOUNCE_MS)
    }

    async function save(): Promise<void> {
      const view = viewRef.current
      if (!view) return
      const content = view.state.doc.toString()
      const result = await window.resqra.fs.writeFile({
        rootPath: props.rootPath,
        relativePath: props.relativePath,
        content
      })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setErrorMessage(null)
      setIsDirty(false)
    }

    async function load(): Promise<void> {
      setErrorMessage(null)
      setIsDirty(false)

      const result = await window.resqra.fs.readFile({
        rootPath: props.rootPath,
        relativePath: props.relativePath
      })
      if (cancelled || !containerRef.current) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }

      const state = EditorState.create({
        doc: result.data.content,
        extensions: [
          basicSetup,
          markdown(),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              setIsDirty(true)
              scheduleAutoSave()
              props.onContentChange?.(update.state.doc.toString())
            }
          })
        ]
      })

      viewRef.current?.destroy()
      viewRef.current = new EditorView({ state, parent: containerRef.current })
      props.onContentChange?.(result.data.content)
    }

    void load()

    return () => {
      cancelled = true
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
      }
      viewRef.current?.destroy()
      viewRef.current = null
    }
  }, [props.rootPath, props.relativePath])

  return (
    <div data-testid="markdown-editor">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <p data-testid="markdown-editor-dirty-state">
        {isDirty ? '未保存の変更があります' : '保存済み'}
      </p>
      <div ref={containerRef} />
    </div>
  )
}
