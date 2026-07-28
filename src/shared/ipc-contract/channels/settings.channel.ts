// fs.channel.tsと同じ理由（`sandbox: true`なPreloadはzod等のnode_modulesをrequireできない）で、
// チャンネル名だけを独立ファイルに分離している。
export const SETTINGS_GET_CHANNEL = 'settings:get' as const
export const SETTINGS_UPDATE_CHANNEL = 'settings:update' as const
