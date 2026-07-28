// design.md 5.1節のチャンネル名前空間規約。`app`は本タスクの動作確認用サンプルチャンネル
// （app:ping）のための予約名前空間で、個別ドメインには割り当てない。
export const IPC_NAMESPACES = [
  'app',
  'project',
  'fs',
  'task',
  'checkpoint',
  'restore',
  'agent',
  'terminal',
  'search',
  'settings'
] as const

export type IpcNamespace = (typeof IPC_NAMESPACES)[number]

export function isValidChannelName(channel: string): boolean {
  const [namespace] = channel.split(':')
  return (IPC_NAMESPACES as readonly string[]).includes(namespace)
}
