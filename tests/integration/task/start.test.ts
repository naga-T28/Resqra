import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getTaskStartContext, startTask } from '../../../src/main/task/start'
import { createTask } from '../../../src/main/task/create'
import { rebuildTaskIndex } from '../../../src/main/task/task-index'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'

const TASK_CONTENT = [
  '---',
  'id: TASK-005',
  'title: サンプルタスク',
  'status: backlog',
  '---',
  '',
  '# TASK-005 サンプルタスク'
].join('\n')

describe('getTaskStartContext / startTask（TASK開始フローの統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let tasksDirPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-task-start-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    tasksDirPath = path.join(projectRootPath, 'tasks')
    await mkdir(tasksDirPath, { recursive: true })
    await writeFile(path.join(tasksDirPath, 'TASK-005-sample.md'), TASK_CONTENT, 'utf-8')
    db = openHistoryDb(projectRootPath)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 開始フローを実行すると、AGENTS.md等と対象TASKの内容が取得できる', async () => {
    await writeFile(path.join(projectRootPath, 'AGENTS.md'), 'エージェント向けルール', 'utf-8')
    await writeFile(path.join(projectRootPath, 'PROGRESS.md'), '進捗状況', 'utf-8')

    const result = await getTaskStartContext(projectRootPath, 'TASK-005')

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.context.agentsMd).toBe('エージェント向けルール')
    expect(result.context.progressMd).toBe('進捗状況')
    expect(result.context.taskContent).toBe(TASK_CONTENT)
    expect(result.context.contextFileCandidates).toEqual([
      'AGENTS.md',
      'PROGRESS.md',
      'ROADMAP.md',
      'DECISIONS.md',
      'tasks/TASK-005-sample.md'
    ])
  })

  it('異常系: 存在しないファイル（ROADMAP.md等）があってもエラーにならず空文字列として扱われる', async () => {
    const result = await getTaskStartContext(projectRootPath, 'TASK-005')

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.context.roadmapMd).toBe('')
    expect(result.context.decisionsMd).toBe('')
  })

  it('異常系: 存在しないTASK IDを指定するとTASK_NOT_FOUNDが返る', async () => {
    const result = await getTaskStartContext(projectRootPath, 'TASK-999')

    expect(result).toEqual({ ok: false, reason: 'TASK_NOT_FOUND' })
  })

  it('正常系: startTaskを実行するとFront Matterのstatusがin_progressに変更され、task_indexにも反映される', async () => {
    const result = await startTask(projectRootPath, 'TASK-005')

    expect(result).toEqual({ ok: true })

    const updatedContent = await readFile(path.join(tasksDirPath, 'TASK-005-sample.md'), 'utf-8')
    expect(updatedContent).toContain('status: in_progress')
    expect(updatedContent).not.toContain('status: backlog')

    const entries = await rebuildTaskIndex(db, tasksDirPath)
    const entry = entries.find((candidate) => candidate.taskId === 'TASK-005')
    expect(entry?.status).toBe('in_progress')
  })

  it('異常系: 存在しないTASK IDに対するstartTaskはTASK_NOT_FOUNDを返す', async () => {
    const result = await startTask(projectRootPath, 'TASK-999')

    expect(result).toEqual({ ok: false, reason: 'TASK_NOT_FOUND' })
  })

  it('異常系: Front MatterがないTASKファイルに対するstartTaskはNO_FRONT_MATTERを返す', async () => {
    await writeFile(
      path.join(tasksDirPath, 'TASK-006-no-front-matter.md'),
      '# TASK-006 タイトルのみ',
      'utf-8'
    )

    const result = await startTask(projectRootPath, 'TASK-006')

    expect(result).toEqual({ ok: false, reason: 'NO_FRONT_MATTER' })
  })

  it('回帰確認: TASK-037のcreateTaskで作成したTASKに対してTASK-038のstartTaskが成功する', async () => {
    const createResult = await createTask(projectRootPath, {
      id: 'TASK-007',
      title: '作成直後開始確認タスク',
      slug: 'create-then-start'
    })
    expect(createResult).toEqual({ ok: true, relativePath: 'tasks/TASK-007-create-then-start.md' })

    const startResult = await startTask(projectRootPath, 'TASK-007')

    expect(startResult).toEqual({ ok: true })
    const updatedContent = await readFile(
      path.join(tasksDirPath, 'TASK-007-create-then-start.md'),
      'utf-8'
    )
    expect(updatedContent).toContain('status: in_progress')
  })
})
