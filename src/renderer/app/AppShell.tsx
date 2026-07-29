import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../preload'
import './app-shell.css'
import { ProjectContextProvider, useProjectContext } from './ProjectContext'
import { ProjectPanel } from '../features/project/ProjectPanel'
import { DashboardView } from '../features/dashboard/DashboardView'
import { FilePanel } from '../features/file-tree/FilePanel'
import { SplitView } from '../features/editor/SplitView'
import { TaskPanel } from '../features/tasks/TaskPanel'
import { DailyRecordView } from '../features/calendar/DailyRecordView'
import { MonthlyCalendarView } from '../features/calendar/MonthlyCalendarView'
import { SearchPanel } from '../features/search/SearchPanel'
import { TerminalTabs } from '../features/terminal/TerminalTabs'
import { GlobalSettingsView } from '../features/settings/GlobalSettingsView'
import { HistoryList } from '../features/history/HistoryList'
import { RestoreRecoveryDialog } from '../features/history/RestoreRecoveryDialog'
import { AgentPanel } from '../features/agent/AgentPanel'
import { SidebarTabs, type SidebarTabDefinition } from './SidebarTabs'
import { WorkspaceTabs, type WorkspaceTabDefinition } from './WorkspaceTabs'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

interface OpenFileTab {
  readonly id: string
  readonly rootPath: string
  readonly relativePath: string
}

/**
 * requirements.md 5.2節の左サイドバータブ（「プロジェクト」「ファイル」「タスク」「履歴」）と、
 * 中央ワークスペースでの複数Markdownファイルのタブ表示・分割編集/プレビューを統合する
 * （TASK-041〜043, 049）。ターミナル・設定の恒久的なタブ化は今後の課題として残る
 * （TASK-042の暫定モーダル形式を継続）。
 */
function AppWorkspace(): JSX.Element {
  const { activeProjectId } = useProjectContext()
  const [openFiles, setOpenFiles] = useState<readonly OpenFileTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [activeProjectRootPath, setActiveProjectRootPath] = useState<string | null>(null)
  const [isTerminalOpen, setIsTerminalOpen] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadRootPath(): Promise<void> {
      setActiveProjectRootPath(null)
      if (!activeProjectId) {
        return
      }
      const result = await window.resqra.project.list()
      if (cancelled || !result.ok) {
        return
      }
      const project = result.data.projects.find((item) => item.id === activeProjectId)
      setActiveProjectRootPath(project?.rootPath ?? null)
    }

    void loadRootPath()
    return () => {
      cancelled = true
    }
  }, [activeProjectId])

  function handleOpenFile(rootPath: string, relativePath: string): void {
    const id = `${rootPath}:${relativePath}`
    setOpenFiles((current) =>
      current.some((tab) => tab.id === id) ? current : [...current, { id, rootPath, relativePath }]
    )
    setActiveTabId(id)
  }

  function handleCloseTab(id: string): void {
    setOpenFiles((current) => current.filter((tab) => tab.id !== id))
    setActiveTabId((current) => {
      if (current !== id) {
        return current
      }
      const remaining = openFiles.filter((tab) => tab.id !== id)
      return remaining.length > 0 ? remaining[remaining.length - 1].id : null
    })
  }

  const sidebarTabs: readonly SidebarTabDefinition[] = [
    { id: 'project', label: 'プロジェクト', content: <ProjectPanel /> },
    { id: 'dashboard', label: 'ダッシュボード', content: <DashboardView /> },
    { id: 'file', label: 'ファイル', content: <FilePanel onOpenFile={handleOpenFile} /> },
    {
      id: 'calendar',
      label: 'カレンダー',
      content: (
        <div data-testid="calendar-panel">
          {activeProjectId && activeProjectRootPath && (
            <MonthlyCalendarView
              rootPath={activeProjectRootPath}
              projectId={activeProjectId}
              onOpenNote={handleOpenFile}
            />
          )}
          <DailyRecordView onOpenNote={handleOpenFile} />
        </div>
      )
    },
    { id: 'task', label: 'タスク', content: <TaskPanel /> },
    { id: 'search', label: '検索', content: <SearchPanel onOpenFile={handleOpenFile} /> },
    { id: 'history', label: '履歴', content: <HistoryList /> }
  ]

  const workspaceTabs: readonly WorkspaceTabDefinition[] = openFiles.map((tab) => ({
    id: tab.id,
    label: tab.relativePath,
    content: <SplitView rootPath={tab.rootPath} relativePath={tab.relativePath} />
  }))

  return (
    <div className="app-shell">
      <div className="app-shell__body">
        <aside className="app-shell__sidebar" data-testid="left-sidebar">
          <SidebarTabs tabs={sidebarTabs} />
        </aside>
        <main className="app-shell__workspace" data-testid="main-workspace">
          {openFiles.length > 0 ? (
            <WorkspaceTabs
              tabs={workspaceTabs}
              activeTabId={activeTabId}
              onSelectTab={setActiveTabId}
              onCloseTab={handleCloseTab}
            />
          ) : (
            'Main Workspace'
          )}
        </main>
        <aside className="app-shell__agent-panel" data-testid="right-agent-panel">
          {activeProjectId && activeProjectRootPath ? (
            <AgentPanel rootPath={activeProjectRootPath} projectId={activeProjectId} />
          ) : (
            'Right AI Panel'
          )}
        </aside>
      </div>
      <footer className="app-shell__status-bar" data-testid="status-bar">
        <button type="button" onClick={() => setIsTerminalOpen(true)}>
          ターミナル
        </button>
        <button type="button" onClick={() => setIsSettingsOpen(true)}>
          設定
        </button>
        Status Bar
      </footer>
      {isTerminalOpen && activeProjectRootPath && (
        <div data-testid="terminal-overlay">
          <button type="button" onClick={() => setIsTerminalOpen(false)}>
            閉じる
          </button>
          <TerminalTabs rootPath={activeProjectRootPath} />
        </div>
      )}
      {isSettingsOpen && (
        <div data-testid="settings-overlay">
          <button type="button" onClick={() => setIsSettingsOpen(false)}>
            閉じる
          </button>
          <GlobalSettingsView />
        </div>
      )}
      {activeProjectRootPath && <RestoreRecoveryDialog rootPath={activeProjectRootPath} />}
    </div>
  )
}

export function AppShell(): JSX.Element {
  return (
    <ProjectContextProvider>
      <AppWorkspace />
    </ProjectContextProvider>
  )
}
