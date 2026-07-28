import type { AgentPermissionMode } from './adapter'

/**
 * requirements.md 13.4節: MVPで「プロジェクト外アクセスを防止する」と保証する対象は
 * Read OnlyとAsk Before Editの2モードに限定される。ファイル編集の適用（実ファイルへの
 * 反映）が許可されるのはAsk Before Editのみで、Read Onlyでは常に拒否する。
 * Workspace Edit / Command Executionの扱いはT-AGENT-080（未タスク化）で扱う。
 */
export function canApplyFileEdits(mode: AgentPermissionMode): boolean {
  return mode === 'ask-before-edit'
}
