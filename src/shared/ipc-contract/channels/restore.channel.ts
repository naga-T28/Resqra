// fs.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名だけを独立ファイルに分離している。
// TASK-062: 単一ファイル復元（IPC+UI）
export const RESTORE_PREVIEW_CHANNEL = 'restore:preview' as const
export const RESTORE_APPLY_SINGLE_FILE_CHANNEL = 'restore:apply-single-file' as const
// TASK-063: 起動時ロールバック/再試行判定
export const RESTORE_LIST_INCOMPLETE_CHANNEL = 'restore:list-incomplete' as const
export const RESTORE_ROLLBACK_INCOMPLETE_CHANNEL = 'restore:rollback-incomplete' as const
export const RESTORE_RETRY_INCOMPLETE_CHANNEL = 'restore:retry-incomplete' as const
