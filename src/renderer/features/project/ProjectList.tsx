import { useCallback, useEffect, useState, type JSX, type MouseEvent } from 'react'
import type { ResqraApi } from '../../../preload'
import type { ProjectListItem } from '../../../shared/ipc-contract/channels/project'
import { useProjectContext } from '../../app/ProjectContext'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

/**
 * requirements.md 6.2節のプロジェクト一覧（基本情報のみ）。
 * 研究フェーズ・作業中TASK等の拡張メタデータはdocs/tasks.md T-PROJ-060（本バッチ範囲外）で追加する。
 */
export function ProjectList(): JSX.Element {
  const { activeProjectId, switchProject } = useProjectContext()
  const [projects, setProjects] = useState<ProjectListItem[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const result = await window.resqra.project.list()
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setProjects(result.data.projects)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  async function handleDelete(id: string, event: MouseEvent): Promise<void> {
    event.stopPropagation()
    const result = await window.resqra.project.delete({ id })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    await reload()
  }

  return (
    <div data-testid="project-list">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <ul>
        {projects.map((project) => (
          <li
            key={project.id}
            data-testid="project-list-item"
            aria-current={project.id === activeProjectId ? 'true' : undefined}
            onClick={() => void switchProject(project.id)}
          >
            <span>{project.name}</span>
            <span>{project.rootPath}</span>
            <span>{project.description}</span>
            <span>{project.updatedAt}</span>
            <button type="button" onClick={(event) => void handleDelete(project.id, event)}>
              削除
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
