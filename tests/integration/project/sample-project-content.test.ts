import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// TASK-050の受け入れ基準を検証する。TASK-050自身は「テスト: なし」（静的データのため）
// としているが、今回のバッチの指示（正常系・異常系のテストを作る）に沿って、
// 内容が実際に存在することを programmatic に確認する軽量な検証を追加した（意図的な逸脱）。
const SAMPLE_PROJECT_ROOT = join(__dirname, '../../../resources/sample-project')

function readFrontMatterField(content: string, field: string): string | null {
  const match = new RegExp(`^${field}:\\s*(.*)$`, 'm').exec(content)
  return match ? match[1].trim() : null
}

describe('resources/sample-project の内容整備（TASK-050）', () => {
  it('正常系: tasks/配下にbacklog/in_progress/doneを含む複数のTASKファイルが存在する', () => {
    const tasksDir = join(SAMPLE_PROJECT_ROOT, 'tasks')
    const taskFiles = readdirSync(tasksDir).filter((name) => name.endsWith('.md'))
    expect(taskFiles.length).toBeGreaterThanOrEqual(2)

    const statuses = taskFiles.map((fileName) => {
      const content = readFileSync(join(tasksDir, fileName), 'utf-8')
      return readFrontMatterField(content, 'status')
    })

    expect(statuses).toContain('backlog')
    expect(statuses).toContain('in_progress')
    expect(statuses).toContain('done')
  })

  it('正常系: PROGRESS.mdに架空の研究プロジェクトとしての具体的な進捗内容が記載されている', () => {
    const content = readFileSync(join(SAMPLE_PROJECT_ROOT, 'PROGRESS.md'), 'utf-8')
    expect(content).toContain('## 現在のフェーズ')
    expect(content).toContain('## 完了した内容')
    expect(content.length).toBeGreaterThan(100)
  })

  it('正常系: 日次・週次記録ディレクトリにサンプルファイルが1件以上存在する', () => {
    const dailyDir = join(SAMPLE_PROJECT_ROOT, 'outputs', 'reports', 'daily')
    const weeklyDir = join(SAMPLE_PROJECT_ROOT, 'outputs', 'reports', 'weekly')

    const dailyFiles = readdirSync(dailyDir).filter((name) => name.endsWith('.md'))
    const weeklyFiles = readdirSync(weeklyDir).filter((name) => name.endsWith('.md'))

    expect(dailyFiles.length).toBeGreaterThanOrEqual(1)
    expect(weeklyFiles.length).toBeGreaterThanOrEqual(1)
  })

  it('異常系: 存在しないTASKステータス（backlog/in_progress/done以外）は含まれない', () => {
    const tasksDir = join(SAMPLE_PROJECT_ROOT, 'tasks')
    const taskFiles = readdirSync(tasksDir).filter((name) => name.endsWith('.md'))
    const allowedStatuses = new Set(['backlog', 'in_progress', 'done'])

    for (const fileName of taskFiles) {
      const content = readFileSync(join(tasksDir, fileName), 'utf-8')
      const status = readFrontMatterField(content, 'status')
      expect(status).not.toBeNull()
      expect(allowedStatuses.has(status as string)).toBe(true)
    }
  })
})
