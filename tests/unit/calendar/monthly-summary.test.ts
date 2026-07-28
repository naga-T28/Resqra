import { mkdir, mkdtemp, rm, writeFile, utimes } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'
import { buildMonthlySummary } from '../../../src/main/calendar/monthly-summary'

function insertCheckpoint(
  db: HistoryDb,
  input: { id: string; projectId: string; createdAt: string; files: readonly string[] }
): void {
  db.prepare(
    `INSERT INTO checkpoints
      (id, project_id, parent_checkpoint_id, type, title, description, task_id,
       research_session_id, created_by, created_at, file_count, added_lines,
       deleted_lines, is_milestone)
     VALUES (@id, @projectId, NULL, 'manual', 'test', '', NULL, NULL, 'user', @createdAt,
       @fileCount, 0, 0, 0)`
  ).run({
    id: input.id,
    projectId: input.projectId,
    createdAt: input.createdAt,
    fileCount: input.files.length
  })

  const insertFile = db.prepare(
    `INSERT INTO checkpoint_files
      (checkpoint_id, file_path, content_hash, change_type, previous_path, file_size,
       mime_type, storage_mode)
     VALUES (@checkpointId, @filePath, 'dummy-hash', 'modified', NULL, 0, 'text/plain', 'full')`
  )
  for (const filePath of input.files) {
    insertFile.run({ checkpointId: input.id, filePath })
  }
}

async function writeTaskFile(
  tasksDirPath: string,
  fileName: string,
  frontMatter: Record<string, string>,
  updatedAt: Date
): Promise<void> {
  const lines = [
    '---',
    ...Object.entries(frontMatter).map(([key, value]) => `${key}: ${value}`),
    '---',
    ''
  ]
  const filePath = path.join(tasksDirPath, fileName)
  await writeFile(filePath, lines.join('\n'), 'utf-8')
  await utimes(filePath, updatedAt, updatedAt)
}

describe('buildMonthlySummary（月間カレンダー集計、TASK-052/055）', () => {
  let workDir: string
  let projectRootPath: string
  let tasksDirPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-monthly-summary-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    tasksDirPath = path.join(projectRootPath, 'tasks')
    await mkdir(tasksDirPath, { recursive: true })
    db = openHistoryDb(projectRootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 指定した年月の日数分の集計マップが返る', async () => {
    const summary = await buildMonthlySummary(projectRootPath, db, 'project-001', 2026, 2)

    expect(summary.days).toHaveLength(28)
    expect(summary.days[0]?.date).toBe('2026-02-01')
    expect(summary.days[27]?.date).toBe('2026-02-28')
  })

  it('正常系: チェックポイント作成日にcheckpointCount・changedFileNames（TASK-055）が反映される', async () => {
    insertCheckpoint(db, {
      id: 'cp-1',
      projectId: 'project-001',
      createdAt: '2026-02-10T09:00:00.000Z',
      files: ['note1.md', 'note2.md']
    })

    const summary = await buildMonthlySummary(projectRootPath, db, 'project-001', 2026, 2)

    const day10 = summary.days.find((day) => day.date === '2026-02-10')
    expect(day10?.checkpointCount).toBe(1)
    expect([...(day10?.changedFileNames ?? [])].sort()).toEqual(['note1.md', 'note2.md'])
  })

  it('正常系: 完了TASK数・期限TASK有無・更新TASKタイトル（TASK-055）が反映される', async () => {
    await writeTaskFile(
      tasksDirPath,
      'TASK-001-done.md',
      { id: 'TASK-001', title: '完了タスク', status: 'done' },
      new Date('2026-02-15T00:00:00.000Z')
    )
    await writeTaskFile(
      tasksDirPath,
      'TASK-002-due.md',
      { id: 'TASK-002', title: '期限タスク', status: 'backlog', dueDate: '2026-02-20' },
      new Date('2026-02-05T00:00:00.000Z')
    )

    const summary = await buildMonthlySummary(projectRootPath, db, 'project-001', 2026, 2)

    const day15 = summary.days.find((day) => day.date === '2026-02-15')
    expect(day15?.completedTaskCount).toBe(1)
    expect(day15?.updatedTaskTitles).toEqual(['完了タスク'])

    const day20 = summary.days.find((day) => day.date === '2026-02-20')
    expect(day20?.hasDueTask).toBe(true)
  })

  it('異常系(境界値): 月をまたぐチェックポイント・TASKが含まれない', async () => {
    insertCheckpoint(db, {
      id: 'cp-prev-month',
      projectId: 'project-001',
      createdAt: '2026-01-31T23:59:00.000Z',
      files: ['old.md']
    })
    insertCheckpoint(db, {
      id: 'cp-next-month',
      projectId: 'project-001',
      createdAt: '2026-03-01T00:00:00.000Z',
      files: ['new.md']
    })
    await writeTaskFile(
      tasksDirPath,
      'TASK-003-other-month.md',
      { id: 'TASK-003', title: '他月のタスク', status: 'done' },
      new Date('2026-01-31T23:00:00.000Z')
    )

    const summary = await buildMonthlySummary(projectRootPath, db, 'project-001', 2026, 2)

    const totalCheckpointCount = summary.days.reduce((sum, day) => sum + day.checkpointCount, 0)
    const totalCompletedTaskCount = summary.days.reduce(
      (sum, day) => sum + day.completedTaskCount,
      0
    )
    expect(totalCheckpointCount).toBe(0)
    expect(totalCompletedTaskCount).toBe(0)
  })

  it('境界値: チェックポイント0件・TASK0件の月では全日程がゼロ値/空配列で返る', async () => {
    const summary = await buildMonthlySummary(projectRootPath, db, 'project-001', 2026, 4)

    expect(summary.days).toHaveLength(30)
    for (const day of summary.days) {
      expect(day.completedTaskCount).toBe(0)
      expect(day.checkpointCount).toBe(0)
      expect(day.hasDueTask).toBe(false)
      expect(day.changedFileNames).toEqual([])
      expect(day.updatedTaskTitles).toEqual([])
    }
  })
})
