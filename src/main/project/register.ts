import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import type { AppDb, ProjectRecord } from '../db/app-db'
import { resolveWithinRoot } from '../security/path-guard'
import { DEFAULT_PROTECTED_PATH_PATTERNS } from '../security/path-rules'
import { createConfigStore, type ConfigStore } from './config-store'

export interface RegisterProjectInput {
  readonly name: string
  readonly rootPath: string
  readonly description?: string
  readonly color?: string
  readonly defaultAgent: string
  readonly useBuiltInHistory: boolean
  // 保護対象パス・主要管理ファイルのパスはrootPath基準の相対パス（requirements.md 6.1節）。
  // 省略時は保護対象パスにTASK-006の既定候補を提案する（requirements.md 6.5節: 初回設定時の提案）。
  readonly protectedPaths?: readonly string[]
  readonly primaryManagementFilePaths?: readonly string[]
}

export interface RegisterProjectSuccess {
  readonly ok: true
  readonly project: ProjectRecord
}

export interface RegisterProjectFailure {
  readonly ok: false
  readonly reason:
    | 'ROOT_PATH_NOT_FOUND'
    | 'ROOT_PATH_NOT_DIRECTORY'
    | 'PATH_TRAVERSAL_DETECTED'
    | 'CONFIG_SECRET_VALUE_DETECTED'
}

export type RegisterProjectResult = RegisterProjectSuccess | RegisterProjectFailure

function hasTraversal(rootPath: string, relativePaths: readonly string[]): boolean {
  return relativePaths.some((relativePath) => !resolveWithinRoot(rootPath, relativePath).ok)
}

/**
 * 既存フォルダを研究プロジェクトとして登録する（requirements.md 6.1節）。
 * 保護対象パス・主要管理ファイルのパスは、TASK-005のパストラバーサルガード
 * （resolveWithinRoot）でrootPath外を指していないか検証してから保存する。
 */
export async function registerProject(
  input: RegisterProjectInput,
  appDb: AppDb,
  configStoreFactory: (rootPath: string) => ConfigStore = createConfigStore
): Promise<RegisterProjectResult> {
  let rootStat
  try {
    rootStat = await stat(input.rootPath)
  } catch {
    return { ok: false, reason: 'ROOT_PATH_NOT_FOUND' }
  }
  if (!rootStat.isDirectory()) {
    return { ok: false, reason: 'ROOT_PATH_NOT_DIRECTORY' }
  }

  const protectedPaths = input.protectedPaths ?? DEFAULT_PROTECTED_PATH_PATTERNS
  const primaryManagementFilePaths = input.primaryManagementFilePaths ?? []

  if (
    hasTraversal(input.rootPath, protectedPaths) ||
    hasTraversal(input.rootPath, primaryManagementFilePaths)
  ) {
    return { ok: false, reason: 'PATH_TRAVERSAL_DETECTED' }
  }

  const now = new Date().toISOString()
  const project: ProjectRecord = {
    id: randomUUID(),
    name: input.name,
    rootPath: input.rootPath,
    description: input.description ?? '',
    color: input.color ?? '',
    defaultAgent: input.defaultAgent,
    useBuiltInHistory: input.useBuiltInHistory,
    protectedPaths: [...protectedPaths],
    primaryManagementFilePaths: [...primaryManagementFilePaths],
    createdAt: now,
    updatedAt: now
  }

  const configStore = configStoreFactory(input.rootPath)
  const configWriteResult = await configStore.writeConfig({
    name: project.name,
    description: project.description,
    color: project.color,
    defaultAgent: project.defaultAgent,
    useBuiltInHistory: project.useBuiltInHistory,
    protectedPaths: project.protectedPaths,
    // TASK-070: 除外パスは登録時点では入力を受け付けず、既定で空配列とする
    // （設定UIから後で追加する想定）。
    excludedPaths: [],
    primaryManagementFilePaths: project.primaryManagementFilePaths
  })
  if (!configWriteResult.ok) {
    return { ok: false, reason: 'CONFIG_SECRET_VALUE_DETECTED' }
  }

  return { ok: true, project: await appDb.addProject(project) }
}
