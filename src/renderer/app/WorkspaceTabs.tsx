import type { JSX, ReactNode } from 'react'

export interface WorkspaceTabDefinition {
  readonly id: string
  readonly label: string
  readonly content: ReactNode
}

export interface WorkspaceTabsProps {
  readonly tabs: readonly WorkspaceTabDefinition[]
  readonly activeTabId: string | null
  readonly onSelectTab: (id: string) => void
  readonly onCloseTab: (id: string) => void
}

/**
 * requirements.md 5.3節の中央ワークスペース複数タブ（TASK-049）。TASK-041の単一
 * ファイル表示を置き換える。開いているファイルの一覧・アクティブタブはAppShell側で
 * 状態管理し、本コンポーネントはタブバーの表示とクリック操作の伝播のみを担う。
 */
export function WorkspaceTabs(props: WorkspaceTabsProps): JSX.Element {
  const activeTab = props.tabs.find((tab) => tab.id === props.activeTabId) ?? null

  return (
    <div data-testid="workspace-tabs">
      <div role="tablist" data-testid="workspace-tab-list">
        {props.tabs.map((tab) => (
          <span key={tab.id} data-testid="workspace-tab" data-active={tab.id === props.activeTabId}>
            <button
              type="button"
              role="tab"
              aria-selected={tab.id === props.activeTabId}
              onClick={() => props.onSelectTab(tab.id)}
            >
              {tab.label}
            </button>
            <button
              type="button"
              aria-label={`${tab.label}を閉じる`}
              onClick={() => props.onCloseTab(tab.id)}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div data-testid="workspace-tab-panel">{activeTab?.content}</div>
    </div>
  )
}
