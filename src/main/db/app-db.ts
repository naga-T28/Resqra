import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'

export interface ProjectRecord {
  readonly id: string
  readonly name: string
  readonly rootPath: string
  readonly description: string
  readonly color: string
  readonly defaultAgent: string
  readonly useBuiltInHistory: boolean
  readonly protectedPaths: readonly string[]
  readonly primaryManagementFilePaths: readonly string[]
  readonly createdAt: string
  readonly updatedAt: string
}

interface AppDbFileShape {
  readonly version: 1
  readonly projects: readonly ProjectRecord[]
}

export interface AppDb {
  listProjects(): Promise<ProjectRecord[]>
  addProject(record: ProjectRecord): Promise<ProjectRecord>
  /** 指定idのProjectレコードを登録解除する。研究フォルダ自体（rootPath配下）は削除しない。 */
  deleteProject(id: string): Promise<boolean>
}

async function readAppDbFile(dbFilePath: string): Promise<AppDbFileShape> {
  try {
    const raw = await readFile(dbFilePath, 'utf-8')
    const parsed = JSON.parse(raw) as Partial<AppDbFileShape>
    return { version: 1, projects: parsed.projects ?? [] }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { version: 1, projects: [] }
    }
    throw error
  }
}

// 一時ファイルへ書いてからrenameすることで、書き込み途中でのプロセス終了による
// アプリ全体設定DBの破損を避ける（design.md 4.1節: プロジェクト個別データからの分離方針と同様、
// アプリ全体設定側も破損に備える）。
async function writeAppDbFile(dbFilePath: string, data: AppDbFileShape): Promise<void> {
  await mkdir(path.dirname(dbFilePath), { recursive: true })
  const tempFilePath = `${dbFilePath}.tmp-${randomUUID()}`
  await writeFile(tempFilePath, JSON.stringify(data, null, 2), 'utf-8')
  await rename(tempFilePath, dbFilePath)
}

/**
 * アプリ全体設定DB（登録済みプロジェクト一覧）をJSONファイルとして保持する
 * （design.md 4.1節: 「OSのユーザーデータディレクトリ配下の別DB（またはJSON）」）。
 * dbFilePathを注入することで、Electronランタイムなしにテストできる。
 */
export function createAppDb(dbFilePath: string): AppDb {
  return {
    async listProjects(): Promise<ProjectRecord[]> {
      const data = await readAppDbFile(dbFilePath)
      return [...data.projects]
    },

    async addProject(record: ProjectRecord): Promise<ProjectRecord> {
      const data = await readAppDbFile(dbFilePath)
      await writeAppDbFile(dbFilePath, { version: 1, projects: [...data.projects, record] })
      return record
    },

    async deleteProject(id: string): Promise<boolean> {
      const data = await readAppDbFile(dbFilePath)
      const remaining = data.projects.filter((project) => project.id !== id)
      if (remaining.length === data.projects.length) {
        return false
      }
      await writeAppDbFile(dbFilePath, { version: 1, projects: remaining })
      return true
    }
  }
}

/**
 * 本番実行時のアプリ全体設定DBファイルパス。Electron `app.getPath`はMainプロセス
 * ランタイム上でのみ有効なため、この関数はテストでは呼び出さない
 * （credential-store.tsのcreateElectronSafeStorageBackendと同じ方針）。
 */
export function getDefaultAppDbFilePath(): string {
  return path.join(app.getPath('userData'), 'app-db.json')
}
