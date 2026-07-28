import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'
import { createCheckpoint } from '../../../src/main/history/create-checkpoint'
import {
  buildDashboardSummary,
  countTaskStatuses,
  extractHeadingSection,
  extractDecisionHeadings
} from '../../../src/main/dashboard/aggregate'
import type { TaskIndexEntry } from '../../../src/main/task/task-index'

function makeTaskEntry(taskId: string, status: string): TaskIndexEntry {
  return {
    taskId,
    filePath: `${taskId}-sample.md`,
    title: taskId,
    status,
    priority: null,
    phase: null,
    dueDate: null,
    updatedAt: '2026-07-27T00:00:00.000Z'
  }
}

describe('countTaskStatuses（TASK件数集計）', () => {
  it('正常系: backlog/in_progress/doneが混在する場合、それぞれの件数が正しく返る', () => {
    const entries = [
      makeTaskEntry('TASK-001', 'done'),
      makeTaskEntry('TASK-002', 'done'),
      makeTaskEntry('TASK-003', 'in_progress'),
      makeTaskEntry('TASK-004', 'backlog'),
      makeTaskEntry('TASK-005', 'backlog')
    ]

    expect(countTaskStatuses(entries)).toEqual({ done: 2, inProgress: 1, backlog: 2 })
  })

  it('境界値: エントリが0件の場合はすべて0を返す', () => {
    expect(countTaskStatuses([])).toEqual({ done: 0, inProgress: 0, backlog: 0 })
  })
})

describe('extractHeadingSection（PROGRESS.md見出し抽出）', () => {
  it('正常系: 指定した見出し配下のテキストを抽出できる', () => {
    const content = [
      '# PROGRESS',
      '',
      '## 現在のフェーズ',
      '',
      'フェーズ2を実施中。',
      '',
      '## 完了した内容',
      '',
      '- TASK-001'
    ].join('\n')

    expect(extractHeadingSection(content, '現在のフェーズ')).toBe('フェーズ2を実施中。')
  })

  it('異常系: 見出しが存在しない場合は例外にならずnullを返す', () => {
    const content = '# PROGRESS\n\n## 完了した内容\n\n- TASK-001'

    expect(extractHeadingSection(content, '現在のフェーズ')).toBeNull()
  })

  it('異常系: 見出しはあるが本文が空の場合はnullを返す', () => {
    const content = '## 現在のフェーズ\n\n## 完了した内容\n\n- TASK-001'

    expect(extractHeadingSection(content, '現在のフェーズ')).toBeNull()
  })
})

describe('extractDecisionHeadings（DECISIONS.md見出し抽出）', () => {
  it('正常系: 見出し単位の先頭数件を抽出する', () => {
    const content = [
      '# DECISIONS',
      '',
      '## 2026-06-15: 決定その1',
      '',
      '- 内容1',
      '',
      '## 2026-07-02: 決定その2',
      '',
      '- 内容2'
    ].join('\n')

    expect(extractDecisionHeadings(content, 5)).toEqual([
      '2026-06-15: 決定その1',
      '2026-07-02: 決定その2'
    ])
  })

  it('異常系: 見出しが存在しない場合は空配列を返す', () => {
    expect(extractDecisionHeadings('# DECISIONS\n\n本文のみ')).toEqual([])
  })

  it('境界値: limitを超える見出しは切り捨てる', () => {
    const content = ['## 決定1', '## 決定2', '## 決定3'].join('\n\n')

    expect(extractDecisionHeadings(content, 2)).toEqual(['決定1', '決定2'])
  })
})

describe('buildDashboardSummary（集計結果の組み立て統合）', () => {
  let workDir: string
  let projectRootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-dashboard-aggregate-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    db = openHistoryDb(projectRootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: PROGRESS.md/DECISIONS.md/tasks/チェックポイントから集計結果を組み立てる', async () => {
    await writeFile(
      path.join(projectRootPath, 'PROGRESS.md'),
      '## 現在のフェーズ\n\nフェーズ2を実施中。\n\n## 未解決事項\n\n- 課題A\n',
      'utf-8'
    )
    await writeFile(
      path.join(projectRootPath, 'DECISIONS.md'),
      '## 2026-07-02: 決定事項A\n\n- 内容\n',
      'utf-8'
    )
    await writeFile(
      path.join(projectRootPath, 'tasks', 'TASK-001-first.md'),
      '---\nid: TASK-001\ntitle: 最初\nstatus: done\n---\n',
      'utf-8'
    )
    await writeFile(
      path.join(projectRootPath, 'tasks', 'TASK-002-second.md'),
      '---\nid: TASK-002\ntitle: 次\nstatus: in_progress\n---\n',
      'utf-8'
    )
    await writeFile(path.join(projectRootPath, 'note.md'), '本文', 'utf-8')
    const checkpointResult = await createCheckpoint(projectRootPath, db, {
      projectId: 'project-001',
      title: 'チェックポイント',
      description: '',
      type: 'manual',
      taskId: null,
      researchSessionId: null,
      createdBy: 'user',
      changedRelativePaths: ['note.md']
    })
    expect(checkpointResult.ok).toBe(true)

    const summary = await buildDashboardSummary(projectRootPath, 'project-001', db)

    expect(summary.currentPhase).toBe('フェーズ2を実施中。')
    expect(summary.unresolvedIssues).toBe('- 課題A')
    expect(summary.nextTasks).toBeNull()
    expect(summary.currentTaskIds).toEqual(['TASK-002'])
    expect(summary.taskCounts).toEqual({ done: 1, inProgress: 1, backlog: 0 })
    expect(summary.recentDecisions).toEqual(['2026-07-02: 決定事項A'])
    expect(summary.lastResearchAt).not.toBeNull()
  })

  it('境界値: チェックポイントが存在しない場合、最終研究日時はnullになる', async () => {
    const summary = await buildDashboardSummary(projectRootPath, 'project-001', db)

    expect(summary.lastResearchAt).toBeNull()
    expect(summary.currentPhase).toBeNull()
    expect(summary.recentDecisions).toEqual([])
  })
})
