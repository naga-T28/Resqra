// app.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名だけを独立ファイルに分離している。
export const FS_LIST_DIRECTORY_CHANNEL = 'fs:list-directory' as const
export const FS_CREATE_ENTRY_CHANNEL = 'fs:create-entry' as const
export const FS_RENAME_ENTRY_CHANNEL = 'fs:rename-entry' as const
export const FS_DUPLICATE_ENTRY_CHANNEL = 'fs:duplicate-entry' as const
export const FS_DELETE_ENTRY_CHANNEL = 'fs:delete-entry' as const
export const FS_REVEAL_IN_FILE_MANAGER_CHANNEL = 'fs:reveal-in-file-manager' as const
export const FS_READ_FILE_CHANNEL = 'fs:read-file' as const
export const FS_WRITE_FILE_CHANNEL = 'fs:write-file' as const
export const FS_ADD_FAVORITE_CHANNEL = 'fs:add-favorite' as const
export const FS_REMOVE_FAVORITE_CHANNEL = 'fs:remove-favorite' as const
export const FS_LIST_FAVORITES_CHANNEL = 'fs:list-favorites' as const
// TASK-051: 日次記録ビュー
export const FS_ENSURE_DAILY_NOTE_CHANNEL = 'fs:ensure-daily-note' as const
// Main→Rendererへのプッシュ通知チャンネル（design.md 5.3節、TASK-017で発行）。
export const FS_CHANGED_EVENT_CHANNEL = 'fs:changed' as const
