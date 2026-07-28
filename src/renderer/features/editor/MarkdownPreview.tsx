import { useEffect, useMemo, useRef, type JSX } from 'react'
import MarkdownIt from 'markdown-it'
import markdownItKatex from '@vscode/markdown-it-katex'
import mermaid from 'mermaid'
import 'katex/dist/katex.min.css'

export interface MarkdownPreviewProps {
  readonly content: string
}

const FRONT_MATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/

const markdownRenderer = new MarkdownIt({ html: false, linkify: true })
markdownRenderer.use(markdownItKatex, { throwOnError: false })

type FenceRenderRule = NonNullable<typeof markdownRenderer.renderer.rules.fence>

const defaultFenceRenderer: FenceRenderRule =
  markdownRenderer.renderer.rules.fence?.bind(markdownRenderer.renderer.rules) ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

// MermaidはSVG描画にDOM操作（テキスト計測等）が必要なため、ここではプレースホルダの
// `<pre class="mermaid">`を出力するのみにとどめ、実際の描画はマウント後にmermaid.run()で行う。
markdownRenderer.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  if (token.info.trim().toLowerCase() === 'mermaid') {
    return `<pre class="mermaid">${markdownRenderer.utils.escapeHtml(token.content)}</pre>`
  }
  return defaultFenceRenderer(tokens, idx, options, env, self)
}

mermaid.initialize({ startOnLoad: false })

function splitFrontMatter(content: string): {
  readonly frontMatter: string | null
  readonly body: string
} {
  const match = FRONT_MATTER_PATTERN.exec(content)
  if (!match) {
    return { frontMatter: null, body: content }
  }
  return { frontMatter: match[1], body: content.slice(match[0].length) }
}

/**
 * requirements.md 8.2節のMarkdownプレビュー。YAML Front Matterは解析・実行せず、
 * 隣接する`<pre>`として整形表示するのみにとどめる（本文とは別枠で表示）。
 */
export function MarkdownPreview(props: MarkdownPreviewProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const { frontMatter, body } = useMemo(() => splitFrontMatter(props.content), [props.content])
  const html = useMemo(() => markdownRenderer.render(body), [body])

  useEffect(() => {
    if (!containerRef.current) {
      return
    }
    const mermaidBlocks = containerRef.current.querySelectorAll<HTMLElement>('pre.mermaid')
    if (mermaidBlocks.length === 0) {
      return
    }
    void mermaid.run({ nodes: mermaidBlocks })
  }, [html])

  return (
    <div data-testid="markdown-preview">
      {frontMatter !== null && <pre data-testid="markdown-preview-front-matter">{frontMatter}</pre>}
      <div ref={containerRef} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}
