// fs.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名だけを独立ファイルに分離している。
export const TERMINAL_CREATE_CHANNEL = 'terminal:create' as const
export const TERMINAL_WRITE_CHANNEL = 'terminal:write' as const
export const TERMINAL_RESIZE_CHANNEL = 'terminal:resize' as const
export const TERMINAL_KILL_CHANNEL = 'terminal:kill' as const
export const TERMINAL_OPEN_EXTERNAL_CHANNEL = 'terminal:open-external' as const
// Main→Rendererへのプッシュ通知チャンネル。
export const TERMINAL_DATA_EVENT_CHANNEL = 'terminal:data' as const
export const TERMINAL_EXIT_EVENT_CHANNEL = 'terminal:exit' as const
