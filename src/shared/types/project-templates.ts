import { STANDARD_DIRECTORY_NAMES, PRIMARY_MANAGEMENT_FILE_NAMES } from './standard-layout'

export interface ProjectTemplateEntry {
  readonly relativePath: string
  readonly type: 'file' | 'directory'
  readonly initialContent?: string
}

export interface ProjectTemplate {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly entries: readonly ProjectTemplateEntry[]
}

function readmeContent(overview: string): string {
  return `# README\n\n## 概要\n\n${overview}\n\n## 環境構築\n\n## 進め方\n`
}

const AGENTS_CONTENT = '# AGENTS\n\nAIエージェントが本プロジェクトで守るルールをここに記載する。\n'
const PROGRESS_CONTENT =
  '# PROGRESS\n\n## 現在のフェーズ\n\n## 完了した内容\n\n## 作業中\n\n## 次に実行可能なTASK\n'
const ROADMAP_CONTENT = '# ROADMAP\n\n研究全体の中長期計画をここに記載する。\n'
const DECISIONS_CONTENT =
  '# DECISIONS\n\n重要な判断、比較案、根拠、影響、未解決事項をここに記録する。\n'

function managementFileEntries(overview: string): ProjectTemplateEntry[] {
  const [readme, agents, progress, roadmap, decisions] = PRIMARY_MANAGEMENT_FILE_NAMES
  return [
    { relativePath: readme, type: 'file', initialContent: readmeContent(overview) },
    { relativePath: agents, type: 'file', initialContent: AGENTS_CONTENT },
    { relativePath: progress, type: 'file', initialContent: PROGRESS_CONTENT },
    { relativePath: roadmap, type: 'file', initialContent: ROADMAP_CONTENT },
    { relativePath: decisions, type: 'file', initialContent: DECISIONS_CONTENT }
  ]
}

function directoryEntries(names: readonly string[]): ProjectTemplateEntry[] {
  return names.map((relativePath) => ({ relativePath, type: 'directory' }))
}

/**
 * requirements.md 7.3節の初期化テンプレート6種。固定文面の静的データとして持ち、
 * 外部設定ファイルの読み込みは行わない（テンプレート内容自体の研究的妥当性は対象外）。
 * `STANDARD_DIRECTORY_NAMES`/`PRIMARY_MANAGEMENT_FILE_NAMES`（TASK-018）を再利用し、
 * Main（生成ロジック）とRenderer（プレビュー表示）の両方が同じ定義を直接参照する。
 */
export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
  {
    id: 'general',
    name: '汎用研究',
    description: '標準ディレクトリ12種すべてを含む汎用構成。',
    entries: [
      ...managementFileEntries('汎用研究プロジェクトの概要をここに記述してください。'),
      ...directoryEntries(STANDARD_DIRECTORY_NAMES)
    ]
  },
  {
    id: 'nlp-ml',
    name: 'NLP・機械学習研究',
    description: 'データ・実験・ノートブック中心の構成。',
    entries: [
      ...managementFileEntries('NLP・機械学習研究プロジェクトの概要をここに記述してください。'),
      ...directoryEntries([
        'docs',
        'tasks',
        'experiments',
        'data',
        'src',
        'notebooks',
        'tests',
        'outputs',
        'archive'
      ])
    ]
  },
  {
    id: 'delphi',
    name: 'デルファイ調査',
    description: 'デルファイ法による専門家調査中心の構成。',
    entries: [
      ...managementFileEntries('デルファイ調査プロジェクトの概要をここに記述してください。'),
      ...directoryEntries(['docs', 'tasks', 'delphi', 'meetings', 'outputs', 'archive'])
    ]
  },
  {
    id: 'literature-review',
    name: '文献レビュー',
    description: '文献収集・レビュー中心の構成。',
    entries: [
      ...managementFileEntries('文献レビュープロジェクトの概要をここに記述してください。'),
      ...directoryEntries(['docs', 'tasks', 'literature', 'outputs', 'archive'])
    ]
  },
  {
    id: 'experiment-centered',
    name: '実験中心研究',
    description: '実験・データ・コード中心の構成。',
    entries: [
      ...managementFileEntries('実験中心研究プロジェクトの概要をここに記述してください。'),
      ...directoryEntries([
        'docs',
        'tasks',
        'experiments',
        'data',
        'src',
        'notebooks',
        'tests',
        'outputs',
        'archive'
      ])
    ]
  },
  {
    id: 'minimal',
    name: '最小構成',
    description: 'README・PROGRESS・tasksのみの最小構成。',
    entries: [
      {
        relativePath: 'README.md',
        type: 'file',
        initialContent: readmeContent('プロジェクトの概要をここに記述してください。')
      },
      { relativePath: 'PROGRESS.md', type: 'file', initialContent: PROGRESS_CONTENT },
      { relativePath: 'tasks', type: 'directory' }
    ]
  }
] as const

export function getProjectTemplate(templateId: string): ProjectTemplate | undefined {
  return PROJECT_TEMPLATES.find((template) => template.id === templateId)
}
