import type { AppDb } from '../db/app-db'

export interface ProjectListItem {
  readonly id: string
  readonly name: string
  readonly rootPath: string
  readonly description: string
  readonly updatedAt: string
}

/**
 * 登録済みプロジェクトの一覧（基本情報のみ）を返す（requirements.md 6.2節）。
 * 研究フェーズ・作業中TASK等の拡張メタデータはdocs/tasks.md T-PROJ-060（本バッチ範囲外）で追加する。
 * 最終更新日時の新しい順に並べる。
 */
export async function listProjects(appDb: AppDb): Promise<ProjectListItem[]> {
  const projects = await appDb.listProjects()
  return [...projects]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((project) => ({
      id: project.id,
      name: project.name,
      rootPath: project.rootPath,
      description: project.description,
      updatedAt: project.updatedAt
    }))
}
