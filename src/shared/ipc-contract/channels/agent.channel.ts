// fs.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名だけを独立ファイルに分離している。
export const AGENT_CHECK_CONTEXT_PATH_CHANNEL = 'agent:check-context-path' as const
// TASK-056: AI差分承認UI
export const AGENT_APPLY_APPROVED_PATCHES_CHANNEL = 'agent:apply-approved-patches' as const
// TASK-056: 提案パッチと現在のファイル内容との差分プレビュー
// （変更予定ファイルに元々なかったが、承認画面での差分表示に実装上必須のため追加。TASK-039と同様の扱い）
export const AGENT_PREVIEW_PATCH_DIFF_CHANNEL = 'agent:preview-patch-diff' as const
// TASK-065: エージェントセッションIPC
export const AGENT_START_SESSION_CHANNEL = 'agent:start-session' as const
export const AGENT_SEND_MESSAGE_CHANNEL = 'agent:send-message' as const
export const AGENT_CANCEL_SESSION_CHANNEL = 'agent:cancel-session' as const
// Main→Rendererへのプッシュ通知チャンネル（design.md 5.3節、terminal:dataと同じパターン）。
export const AGENT_OUTPUT_EVENT_CHANNEL = 'agent:output' as const
