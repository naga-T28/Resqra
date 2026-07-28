import type { AppDb } from '../db/app-db'

export interface DeleteProjectSuccess {
  readonly ok: true
  readonly id: string
}

export interface DeleteProjectFailure {
  readonly ok: false
  readonly reason: 'PROJECT_NOT_FOUND'
}

export type DeleteProjectResult = DeleteProjectSuccess | DeleteProjectFailure

/**
 * アプリ全体設定DBからプロジェクトの登録を解除する。研究フォルダ自体（rootPath配下）は
 * 削除しない（requirements.md 6.2節: 「削除」はあくまでアプリ内一覧からの登録解除）。
 */
export async function deleteProject(id: string, appDb: AppDb): Promise<DeleteProjectResult> {
  const deleted = await appDb.deleteProject(id)
  if (!deleted) {
    return { ok: false, reason: 'PROJECT_NOT_FOUND' }
  }
  return { ok: true, id }
}
