import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { completeTask } from '../../../src/main/task/complete'

const TASK_CONTENT = [
  '---',
  'id: TASK-005',
  'title: サンプルタスク',
  'status: in_progress',
  '---',
  '',
  '# TASK-005 サンプルタスク'
].join('\n')

describe('completeTask（TASK-044の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let tasksDirPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-task-complete-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    tasksDirPath = path.join(projectRootPath, 'tasks')
    await mkdir(tasksDirPath, { recursive: true })
    await writeFile(path.join(tasksDirPath, 'TASK-005-sample.md'), TASK_CONTENT, 'utf-8')
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: completeTaskを実行するとFront Matterのstatusがdoneに変更される', async () => {
    const result = await completeTask(projectRootPath, 'TASK-005')

    expect(result).toEqual({ ok: true })

    const updatedContent = await readFile(path.join(tasksDirPath, 'TASK-005-sample.md'), 'utf-8')
    expect(updatedContent).toContain('status: done')
    expect(updatedContent).not.toContain('status: in_progress')
  })

  it('異常系: 存在しないTASK IDに対するcompleteTaskはTASK_NOT_FOUNDを返す', async () => {
    const result = await completeTask(projectRootPath, 'TASK-999')

    expect(result).toEqual({ ok: false, reason: 'TASK_NOT_FOUND' })
  })

  it('異常系: Front MatterがないTASKファイルに対するcompleteTaskはNO_FRONT_MATTERを返す', async () => {
    await writeFile(
      path.join(tasksDirPath, 'TASK-006-no-front-matter.md'),
      '# TASK-006 タイトルのみ',
      'utf-8'
    )

    const result = await completeTask(projectRootPath, 'TASK-006')

    expect(result).toEqual({ ok: false, reason: 'NO_FRONT_MATTER' })
  })
})
