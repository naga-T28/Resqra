import { useState, type JSX, type ReactNode } from 'react'

export interface SidebarTabDefinition {
  readonly id: string
  readonly label: string
  readonly content: ReactNode
}

export interface SidebarTabsProps {
  readonly tabs: readonly SidebarTabDefinition[]
}

/**
 * requirements.md 5.2節の左サイドバータブ切替の共通基盤（TASK-041）。各タブの中身
 * （プロジェクト/ファイル等）は呼び出し側が用意し、本コンポーネントはアクティブタブの
 * 管理と表示切替のみを担う。既定では先頭のタブがアクティブになる。
 */
export function SidebarTabs(props: SidebarTabsProps): JSX.Element {
  const [activeTabId, setActiveTabId] = useState<string | undefined>(props.tabs[0]?.id)
  const activeTab = props.tabs.find((tab) => tab.id === activeTabId) ?? props.tabs[0]

  return (
    <div data-testid="sidebar-tabs">
      <div role="tablist" data-testid="sidebar-tab-list">
        {props.tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === activeTab?.id}
            data-testid={`sidebar-tab-${tab.id}`}
            onClick={() => setActiveTabId(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div data-testid="sidebar-tab-panel">{activeTab?.content}</div>
    </div>
  )
}
