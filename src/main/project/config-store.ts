import { promises as fsPromises } from 'node:fs'
import path from 'node:path'
import { atomicWriteFile } from '../fs/atomic-write'

export interface ProjectConfig {
  readonly name: string
  readonly description: string
  readonly color: string
  readonly defaultAgent: string
  readonly useBuiltInHistory: boolean
  readonly protectedPaths: readonly string[]
  /** requirements.md 26.1節。検索・AI・履歴等の除外パス（保護パスとは別概念、TASK-070）。 */
  readonly excludedPaths: readonly string[]
  readonly primaryManagementFilePaths: readonly string[]
}

export const EMPTY_PROJECT_CONFIG: ProjectConfig = {
  name: '',
  description: '',
  color: '',
  defaultAgent: '',
  useBuiltInHistory: false,
  protectedPaths: [],
  excludedPaths: [],
  primaryManagementFilePaths: []
}

// requirements.md 6.5節: local.jsonは端末固有パス・credentialRef等の端末固有かつ非秘密の設定のみを保存する。
export interface ProjectLocalConfig {
  readonly credentialRef?: string
}

export const EMPTY_PROJECT_LOCAL_CONFIG: ProjectLocalConfig = {}

export interface WriteConfigSuccess {
  readonly ok: true
}

export interface WriteConfigFailure {
  readonly ok: false
  readonly reason: 'SECRET_VALUE_DETECTED'
}

export type WriteConfigResult = WriteConfigSuccess | WriteConfigFailure

const KNOWN_SECRET_PREFIXES = ['sk-', 'ghp_', 'gho_', 'akia']
// UUID形式のcredentialRef（8-4-4-4-12桁、ハイフン区切り）は最長の連続英数字が12桁に収まるため、
// 32文字以上の連続英数字を検知するこの正規表現には一致しない。
const LONG_RANDOM_TOKEN_PATTERN = /[A-Za-z0-9]{32,}/

/**
 * 秘密値らしき文字列を検知する（requirements.md 6.5節・18.3節）。
 * 完全な検知を保証するものではない簡易ヒューリスティック。
 */
export function looksLikeSecretValue(value: string): boolean {
  const normalized = value.toLowerCase()
  if (KNOWN_SECRET_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return true
  }
  return LONG_RANDOM_TOKEN_PATTERN.test(value)
}

function containsSecretLikeValue(values: readonly unknown[]): boolean {
  return values.some((value) => {
    if (typeof value === 'string') {
      return looksLikeSecretValue(value)
    }
    if (Array.isArray(value)) {
      return value.some((item) => typeof item === 'string' && looksLikeSecretValue(item))
    }
    return false
  })
}

export interface ConfigStore {
  readConfig(): Promise<ProjectConfig>
  writeConfig(config: ProjectConfig): Promise<WriteConfigResult>
  readLocalConfig(): Promise<ProjectLocalConfig>
  writeLocalConfig(localConfig: ProjectLocalConfig): Promise<WriteConfigResult>
}

async function readJsonFile<T>(filePath: string, defaultValue: T): Promise<T> {
  try {
    const raw = await fsPromises.readFile(filePath, 'utf-8')
    return JSON.parse(raw) as T
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return defaultValue
    }
    throw error
  }
}

async function writeJsonFile(filePath: string, data: object): Promise<WriteConfigResult> {
  if (containsSecretLikeValue(Object.values(data))) {
    return { ok: false, reason: 'SECRET_VALUE_DETECTED' }
  }
  await fsPromises.mkdir(path.dirname(filePath), { recursive: true })
  await atomicWriteFile(filePath, JSON.stringify(data, null, 2))
  return { ok: true }
}

/**
 * `.researchflow/config.json`・`local.json`の読み書きを行う（requirements.md 6.5節、design.md 3.2節）。
 * `.researchflow/`が存在しない既存フォルダでもエラーにならず、既定値（空設定）を返す。
 */
export function createConfigStore(projectRootPath: string): ConfigStore {
  const configFilePath = path.join(projectRootPath, '.researchflow', 'config.json')
  const localConfigFilePath = path.join(projectRootPath, '.researchflow', 'local.json')

  return {
    // TASK-070で`excludedPaths`を追加したため、それ以前に作成された`config.json`（同フィールド
    // を持たない）を読み込んでも欠損しないよう、既定値とマージしてから返す。
    readConfig: async () => ({
      ...EMPTY_PROJECT_CONFIG,
      ...(await readJsonFile(configFilePath, EMPTY_PROJECT_CONFIG))
    }),
    writeConfig: (config) => writeJsonFile(configFilePath, config),
    readLocalConfig: () => readJsonFile(localConfigFilePath, EMPTY_PROJECT_LOCAL_CONFIG),
    writeLocalConfig: (localConfig) => writeJsonFile(localConfigFilePath, localConfig)
  }
}
