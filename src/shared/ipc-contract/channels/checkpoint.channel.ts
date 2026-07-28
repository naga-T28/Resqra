// fs.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名だけを独立ファイルに分離している。
export const CHECKPOINT_PREVIEW_CHANGES_CHANNEL = 'checkpoint:preview-changes' as const
export const CHECKPOINT_CREATE_CHANNEL = 'checkpoint:create' as const
// TASK-043: 履歴一覧・詳細UI
export const CHECKPOINT_LIST_CHANNEL = 'checkpoint:list' as const
export const CHECKPOINT_GET_DETAIL_CHANNEL = 'checkpoint:get-detail' as const
export const CHECKPOINT_READ_FILE_CHANNEL = 'checkpoint:read-file' as const
