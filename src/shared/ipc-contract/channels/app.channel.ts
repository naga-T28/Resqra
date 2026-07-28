// チャンネル名だけを独立ファイルに分離している理由: Electronの`sandbox: true`な
// PreloadはNode/Electron組み込み以外のnode_modules（zod等）をrequireできない。
// スキーマ定義（app.ts）と分けることで、Preloadはzodに一切依存せずこの定数だけを読み込める。
export const APP_PING_CHANNEL = 'app:ping' as const
