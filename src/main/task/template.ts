export interface TaskTemplateInput {
  readonly id: string
  readonly title: string
  readonly status: string
  readonly created: string
}

/**
 * requirements.md 10.2節の標準TASKテンプレート。
 * TASK一覧UI・作成フロー（後続タスク）から呼び出される想定で、本関数自体は
 * ファイルシステムへの書き込みを行わない純粋関数とする（`status`/`created`は
 * 呼び出し側から渡す）。
 *
 * requirements.md 10.2節のテンプレート例自体にはFront Matterの記載がないが、
 * このリポジトリの既存TASKファイル（TASK-001〜036）はすべてFront Matter
 * （`id`/`title`/`status`等）を持ち、TASK-031の一覧表示・TASK-038の状態変更が
 * これを前提とするため、本関数でも先頭にFront Matterを付与する。
 */
export function createTaskTemplate({ id, title, status, created }: TaskTemplateInput): string {
  return [
    '---',
    `id: ${id}`,
    `title: ${title}`,
    `status: ${status}`,
    `created: ${created}`,
    '---',
    '',
    `# ${id} ${title}`,
    '',
    '## 目的',
    '',
    '## 背景',
    '',
    '## 参照ファイル',
    '',
    '## 今回行うこと',
    '',
    '## 今回行わないこと',
    '',
    '## 成果物',
    '',
    '## 完了条件',
    '',
    '- [ ]',
    '',
    '## 作業結果',
    '',
    '### 確認された事実',
    '',
    '### 解釈',
    '',
    '### 決定事項',
    '',
    '### 未解決事項',
    '',
    '## 更新対象',
    '',
    '- PROGRESS.md',
    '- DECISIONS.md',
    '- 関連文書',
    '',
    '## 次のタスク',
    ''
  ].join('\n')
}
