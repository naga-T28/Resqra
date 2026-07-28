// app.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名の定数のみをスキーマ定義（project.ts）と分離している。
export const PROJECT_REGISTER_CHANNEL = 'project:register' as const
export const PROJECT_SELECT_ROOT_FOLDER_CHANNEL = 'project:select-root-folder' as const
export const PROJECT_LIST_CHANNEL = 'project:list' as const
export const PROJECT_DELETE_CHANNEL = 'project:delete' as const
export const PROJECT_SWITCH_CHANNEL = 'project:switch' as const
// Main→Rendererへのプッシュ通知チャンネル（design.md 5.3節）。ipcMain.handleではなく
// webContents.sendで配信するため、他と異なりrequest/responseの契約は持たない。
export const PROJECT_SWITCHED_EVENT_CHANNEL = 'project:switched' as const
export const PROJECT_GET_CONFIG_CHANNEL = 'project:get-config' as const
export const PROJECT_UPDATE_PROTECTED_PATHS_CHANNEL = 'project:update-protected-paths' as const
// TASK-070: 除外パス設定（excludedPaths）
export const PROJECT_UPDATE_EXCLUDED_PATHS_CHANNEL = 'project:update-excluded-paths' as const
export const PROJECT_INIT_FROM_TEMPLATE_CHANNEL = 'project:init-from-template' as const
