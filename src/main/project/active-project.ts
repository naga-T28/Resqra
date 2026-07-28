import type { AppDb } from '../db/app-db'

export interface ProjectSwitchedEvent {
  readonly previousProjectId: string | null
  readonly activeProjectId: string
}

export type ProjectSwitchedListener = (event: ProjectSwitchedEvent) => void

export interface SwitchProjectSuccess {
  readonly ok: true
  readonly event: ProjectSwitchedEvent
}

export interface SwitchProjectFailure {
  readonly ok: false
  readonly reason: 'PROJECT_NOT_FOUND'
}

export type SwitchProjectResult = SwitchProjectSuccess | SwitchProjectFailure

export interface ActiveProjectStore {
  getActiveProjectId(): string | null
  switchTo(projectId: string): Promise<SwitchProjectResult>
  /** 購読を解除する関数を返す。 */
  onSwitched(listener: ProjectSwitchedListener): () => void
}

/**
 * 「現在アクティブなプロジェクト」の単一の真実の情報源（design.md 2.2節）。
 * switchToの呼び出しをキューで直列化し、切替の途中に別の切替が割り込んで
 * 中途半端な状態のまま購読者へ通知されることを防ぐ（requirements.md 22章:
 * 「プロジェクト切り替え中に別プロジェクトへ誤保存しない」）。
 * ファイルツリー・AI作業ルート・ターミナル等の実際の張替ロジックはここでは扱わず、
 * onSwitchedを購読する各機能タスク側に委ねる。
 */
export function createActiveProjectStore(appDb: AppDb): ActiveProjectStore {
  let activeProjectId: string | null = null
  const listeners = new Set<ProjectSwitchedListener>()
  let switchChain: Promise<void> = Promise.resolve()

  function switchTo(projectId: string): Promise<SwitchProjectResult> {
    const resultPromise = switchChain.then(async (): Promise<SwitchProjectResult> => {
      const projects = await appDb.listProjects()
      const exists = projects.some((project) => project.id === projectId)
      if (!exists) {
        return { ok: false, reason: 'PROJECT_NOT_FOUND' }
      }

      const event: ProjectSwitchedEvent = {
        previousProjectId: activeProjectId,
        activeProjectId: projectId
      }
      activeProjectId = projectId
      for (const listener of listeners) {
        listener(event)
      }
      return { ok: true, event }
    })

    switchChain = resultPromise.then(
      () => undefined,
      () => undefined
    )

    return resultPromise
  }

  return {
    getActiveProjectId: () => activeProjectId,
    switchTo,
    onSwitched(listener: ProjectSwitchedListener): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}
