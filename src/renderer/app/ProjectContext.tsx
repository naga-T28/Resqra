import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type JSX,
  type ReactNode
} from 'react'
import type { ResqraApi } from '../../preload'
import type { ProjectSwitchedEvent } from '../../shared/ipc-contract/channels/project'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface ProjectContextValue {
  readonly activeProjectId: string | null
  readonly errorMessage: string | null
  readonly switchProject: (projectId: string) => Promise<void>
}

const ProjectContext = createContext<ProjectContextValue | undefined>(undefined)

export interface ProjectContextProviderProps {
  readonly children: ReactNode
}

/**
 * design.md 2.2節: 「現在アクティブなプロジェクト」の実際の判定はMain側が単一の
 * 真実の情報源として保持する。Rendererはproject:switchedイベントを受け取ってから
 * 画面を更新するため、switchProject自体はactiveProjectIdを直接更新しない。
 */
export function ProjectContextProvider(props: ProjectContextProviderProps): JSX.Element {
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    return window.resqra.project.onSwitched((event: ProjectSwitchedEvent) => {
      setActiveProjectId(event.activeProjectId)
    })
  }, [])

  const switchProject = useCallback(async (projectId: string): Promise<void> => {
    const result = await window.resqra.project.switch({ id: projectId })
    setErrorMessage(result.ok ? null : result.error.message)
  }, [])

  return (
    <ProjectContext.Provider value={{ activeProjectId, errorMessage, switchProject }}>
      {props.children}
    </ProjectContext.Provider>
  )
}

export function useProjectContext(): ProjectContextValue {
  const value = useContext(ProjectContext)
  if (!value) {
    throw new Error('useProjectContext must be used within a ProjectContextProvider')
  }
  return value
}
