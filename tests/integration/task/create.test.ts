import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTask, suggestTaskId } from '../../../src/main/task/create'
import { rebuildTaskIndex } from '../../../src/main/task/task-index'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'

describe('createTask / suggestTaskId（TASK作成フローの統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let tasksDirPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-task-create-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    tasksDirPath = path.join(projectRootPath, 'tasks')
    await mkdir(tasksDirPath, { recursive: true })
    db = openHistoryDb(projectRootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 既存TASKがない場合、TASK-001が提案される', async () => {
    const suggestedId = await suggestTaskId(projectRootPath)

    expect(suggestedId).toBe('TASK-001')
  })

  it('正常系: TASK作成〜一覧反映までの一連が動作する', async () => {
    const suggestedId = await suggestTaskId(projectRootPath)

    const createResult = await createTask(projectRootPath, {
      id: suggestedId,
      title: '新規タスク',
      slug: 'new-task'
    })

    expect(createResult).toEqual({ ok: true, relativePath: 'tasks/TASK-001-new-task.md' })

    const fileContent = await readFile(path.join(tasksDirPath, 'TASK-001-new-task.md'), 'utf-8')
    expect(fileContent).toContain('# TASK-001 新規タスク')
    expect(fileContent).toContain('id: TASK-001')
    expect(fileContent).toContain('status: backlog')

    const entries = await rebuildTaskIndex(db, tasksDirPath)
    expect(entries.map((entry) => entry.taskId)).toContain('TASK-001')
  })

  it('正常系: 作成後にsuggestTaskIdを呼ぶと次の連番が提案される', async () => {
    await createTask(projectRootPath, { id: 'TASK-001', title: '最初', slug: 'first' })

    const nextSuggestedId = await suggestTaskId(projectRootPath)

    expect(nextSuggestedId).toBe('TASK-002')
  })

  it('異常系: 重複IDを指定すると作成が拒否される', async () => {
    await createTask(projectRootPath, { id: 'TASK-001', title: '最初', slug: 'first' })

    const result = await createTask(projectRootPath, {
      id: 'TASK-001',
      title: '重複',
      slug: 'duplicate'
    })

    expect(result).toEqual({ ok: false, reason: 'DUPLICATE_ID' })
  })
})
