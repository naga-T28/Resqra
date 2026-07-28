import { useState, type JSX } from 'react'
import { TerminalView } from './TerminalView'

export interface TerminalTabsProps {
  readonly rootPath: string
}

interface TerminalTabState {
  readonly id: string
  readonly label: string
}

let nextTabSequence = 1

/**
 * requirements.md 14章の複数タブ管理。各タブは独立した`TerminalView`（TASK-028）
 * インスタンスとして描画し、それぞれが自身のセッションを起動・破棄する。
 * 「停止」はタブごとTerminalViewをアンマウントすることで実現する
 * （アンマウント時のクリーンアップで`terminal:kill`が呼ばれる、TASK-028の既存動作）。
 */
export function TerminalTabs(props: TerminalTabsProps): JSX.Element {
  const [tabs, setTabs] = useState<readonly TerminalTabState[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)

  function handleAddTab(): void {
    const id = `terminal-tab-${nextTabSequence}`
    nextTabSequence += 1
    const label = `ターミナル ${tabs.length + 1}`
    setTabs((previous) => [...previous, { id, label }])
    setActiveTabId(id)
  }

  function handleStopTab(tabId: string): void {
    setTabs((previous) => {
      const remaining = previous.filter((tab) => tab.id !== tabId)
      setActiveTabId((previousActiveId) => {
        if (previousActiveId !== tabId) {
          return previousActiveId
        }
        return remaining.length > 0 ? remaining[remaining.length - 1].id : null
      })
      return remaining
    })
  }

  return (
    <div data-testid="terminal-tabs">
      <div data-testid="terminal-tabs-bar">
        <button type="button" onClick={handleAddTab}>
          + 新規タブ
        </button>
        {tabs.map((tab) => (
          <span key={tab.id} data-testid="terminal-tab" data-active={tab.id === activeTabId}>
            <button type="button" onClick={() => setActiveTabId(tab.id)}>
              {tab.label}
            </button>
            <button type="button" onClick={() => handleStopTab(tab.id)}>
              停止
            </button>
          </span>
        ))}
      </div>
      {tabs.map((tab) => (
        <div key={tab.id} hidden={tab.id !== activeTabId} data-testid="terminal-tab-panel">
          <TerminalView rootPath={props.rootPath} />
        </div>
      ))}
    </div>
  )
}
