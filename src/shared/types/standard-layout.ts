// requirements.md 7.1節（主要ファイル）・7.2節（標準ディレクトリ）。
// Main（検出ロジック）とRenderer（専用表示）の両方が同じ一覧を参照する単一の情報源。
export const STANDARD_DIRECTORY_NAMES = [
  'docs',
  'literature',
  'delphi',
  'tasks',
  'experiments',
  'data',
  'src',
  'notebooks',
  'tests',
  'outputs',
  'meetings',
  'archive'
] as const

export const PRIMARY_MANAGEMENT_FILE_NAMES = [
  'README.md',
  'AGENTS.md',
  'PROGRESS.md',
  'ROADMAP.md',
  'DECISIONS.md'
] as const

export type StandardDirectoryName = (typeof STANDARD_DIRECTORY_NAMES)[number]
export type PrimaryManagementFileName = (typeof PRIMARY_MANAGEMENT_FILE_NAMES)[number]
