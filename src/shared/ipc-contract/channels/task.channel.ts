// fs.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名だけを独立ファイルに分離している。
export const TASK_LIST_CHANNEL = 'task:list' as const
export const TASK_SUGGEST_ID_CHANNEL = 'task:suggest-id' as const
export const TASK_CREATE_CHANNEL = 'task:create' as const
export const TASK_GET_START_CONTEXT_CHANNEL = 'task:get-start-context' as const
export const TASK_START_CHANNEL = 'task:start' as const
export const TASK_COMPLETE_CHANNEL = 'task:complete' as const
// TASK-053: ダッシュボード集計ロジック
export const TASK_GET_DASHBOARD_SUMMARY_CHANNEL = 'task:get-dashboard-summary' as const
// TASK-052/055: 月間カレンダーUI・活動情報算出
export const TASK_GET_MONTHLY_SUMMARY_CHANNEL = 'task:get-monthly-summary' as const
