import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// requirements.md 7.2節（標準ディレクトリ）とTASK-004の完了条件
// 「ディレクトリ構成がrequirements.md 7.2と完全に一致する」を検証する。
const SAMPLE_PROJECT_ROOT = join(__dirname, '../../resources/sample-project')

const STANDARD_DIRECTORIES = [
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

const PRIMARY_MARKDOWN_FILES = [
  'README.md',
  'AGENTS.md',
  'PROGRESS.md',
  'ROADMAP.md',
  'DECISIONS.md'
] as const

describe('resources/sample-project skeleton', () => {
  it.each(STANDARD_DIRECTORIES)('正常系: 標準ディレクトリ %s が存在する', (dirName) => {
    const dirPath = join(SAMPLE_PROJECT_ROOT, dirName)
    expect(existsSync(dirPath)).toBe(true)
    expect(statSync(dirPath).isDirectory()).toBe(true)
  })

  it.each(PRIMARY_MARKDOWN_FILES)('正常系: 主要管理ファイル %s が存在する', (fileName) => {
    const filePath = join(SAMPLE_PROJECT_ROOT, fileName)
    expect(existsSync(filePath)).toBe(true)
    expect(statSync(filePath).isFile()).toBe(true)
  })

  it('異常系: 存在しないパスはexistsSyncでfalseと判定される', () => {
    const bogusPath = join(SAMPLE_PROJECT_ROOT, 'does-not-exist')
    expect(existsSync(bogusPath)).toBe(false)
  })
})
