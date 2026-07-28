import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'
import { atomicWriteFile } from '../fs/atomic-write'
import type { ThemeSetting, LogLevelSetting } from '../../shared/ipc-contract/channels/settings'

export type { ThemeSetting, LogLevelSetting }

export interface GlobalSettings {
  readonly theme: ThemeSetting
  readonly language: string
  readonly fontFamily: string
  readonly fontSize: number
  readonly autoSave: boolean
  readonly defaultAgent: string
  readonly terminalShell: string
  readonly logLevel: LogLevelSetting
}

/**
 * requirements.md 25.1節のグローバル設定の既定値。
 * 履歴保存先・容量上限、通知、更新確認はTASK-030の対象外（未解決事項参照）。
 */
export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  theme: 'light',
  language: 'ja',
  fontFamily: 'system-ui',
  fontSize: 14,
  autoSave: true,
  defaultAgent: 'claude-code',
  terminalShell: '',
  logLevel: 'info'
}

/**
 * TASK-008の`app-db.ts`と同様、OSユーザーデータディレクトリ配下のJSONファイルとして
 * 保持する（design.md 4.1節）。ファイルが存在しない場合は既定値にフォールバックする。
 */
export async function readGlobalSettings(filePath: string): Promise<GlobalSettings> {
  try {
    const raw = await readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as Partial<GlobalSettings>
    return { ...DEFAULT_GLOBAL_SETTINGS, ...parsed }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return DEFAULT_GLOBAL_SETTINGS
    }
    throw error
  }
}

/** TASK-014の`atomicWriteFile`（一時ファイル+rename）で保存する。 */
export async function writeGlobalSettings(
  filePath: string,
  settings: GlobalSettings
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  await atomicWriteFile(filePath, JSON.stringify(settings, null, 2))
}

/**
 * 本番実行時のグローバル設定ファイルパス。`app.getPath`はMainプロセスランタイム上
 * でのみ有効なため、この関数はテストでは呼び出さない（app-db.tsと同じ方針）。
 */
export function getDefaultGlobalSettingsFilePath(): string {
  return path.join(app.getPath('userData'), 'global-settings.json')
}
