import {
  getGlobalSettingsContract,
  updateGlobalSettingsContract
} from '../../shared/ipc-contract/channels/settings'
import {
  readGlobalSettings,
  writeGlobalSettings,
  getDefaultGlobalSettingsFilePath
} from '../settings/global-settings'
import { registerIpcHandler } from './registry'

/** requirements.md 25.1節のグローバル設定IPC。 */
export function registerSettingsIpcHandlers(): void {
  const settingsFilePath = getDefaultGlobalSettingsFilePath()

  registerIpcHandler(getGlobalSettingsContract, () => readGlobalSettings(settingsFilePath))

  registerIpcHandler(updateGlobalSettingsContract, async (input) => {
    await writeGlobalSettings(settingsFilePath, input)
    return input
  })
}
