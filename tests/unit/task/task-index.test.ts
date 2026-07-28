import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'
import { parseTaskFile, rebuildTaskIndex } from '../../../src/main/task/task-index'

describe('parseTaskFile（Front Matter解析）', () => {
  it('正常系: 標準テンプレートのFront Matterからフィールドを抽出できる', () => {
    const content = [
      '---',
      'id: TASK-005',
      'title: サンプルタスク',
      'status: in_progress',
      'priority: high',
      'phase: file-management',
      'depends_on:',
      '  - TASK-001',
      '  - TASK-002',
      'created: 2026-07-27',
      '---',
      '',
      '# TASK-005 サンプルタスク'
    ].join('\n')

    const entry = parseTaskFile('TASK-005-sample.md', content, '2026-07-27T00:00:00.000Z')

    expect(entry).toEqual({
      taskId: 'TASK-005',
      filePath: 'TASK-005-sample.md',
      title: 'サンプルタスク',
      status: 'in_progress',
      priority: 'high',
      phase: 'file-management',
      dueDate: null,
      updatedAt: '2026-07-27T00:00:00.000Z'
    })
  })

  it('異常系: Front Matterがなくてもファイル名からtaskIdを補完し、既定値でエラーにならない', () => {
    const content = '# TASK-007 タイトルなしファイル\n\n本文のみ。'

    const entry = parseTaskFile('TASK-007-no-front-matter.md', content, '2026-07-27T00:00:00.000Z')

    expect(entry).toEqual({
      taskId: 'TASK-007',
      filePath: 'TASK-007-no-front-matter.md',
      title: 'TASK-007-no-front-matter.md',
      status: 'backlog',
      priority: null,
      phase: null,
      dueDate: null,
      updatedAt: '2026-07-27T00:00:00.000Z'
    })
  })

  it('異常系: Front MatterにidもなくファイルもTASK-XXX形式でない場合はnullを返す', () => {
    const content = '---\ntitle: 迷子ファイル\n---\n本文'

    const entry = parseTaskFile('README.md', content, '2026-07-27T00:00:00.000Z')

    expect(entry).toBeNull()
  })
})

describe('rebuildTaskIndex（task_index再構築の統合テスト）', () => {
  let workDir: string
  let tasksDirPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-task-index-test-'))
    tasksDirPath = path.join(workDir, 'tasks')
    await mkdir(tasksDirPath, { recursive: true })
    db = openHistoryDb(workDir)
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: tasksディレクトリ配下のMarkdownファイルがtask_indexへ反映される', async () => {
    await writeFile(
      path.join(tasksDirPath, 'TASK-001-first.md'),
      '---\nid: TASK-001\ntitle: 最初のタスク\nstatus: done\n---\n',
      'utf-8'
    )
    await writeFile(
      path.join(tasksDirPath, 'TASK-002-second.md'),
      '---\nid: TASK-002\ntitle: 次のタスク\nstatus: backlog\n---\n',
      'utf-8'
    )

    const entries = await rebuildTaskIndex(db, tasksDirPath)

    expect(entries.map((entry) => entry.taskId)).toEqual(['TASK-001', 'TASK-002'])
    const rows = db.prepare('SELECT task_id FROM task_index ORDER BY task_id').all()
    expect(rows).toEqual([{ task_id: 'TASK-001' }, { task_id: 'TASK-002' }])
  })

  it('正常系: 2回目の再構築は前回のレコードを置き換える（削除されたファイルは一覧から消える）', async () => {
    await writeFile(
      path.join(tasksDirPath, 'TASK-001-first.md'),
      '---\nid: TASK-001\ntitle: 最初のタスク\nstatus: done\n---\n',
      'utf-8'
    )
    await rebuildTaskIndex(db, tasksDirPath)
    await rm(path.join(tasksDirPath, 'TASK-001-first.md'))
    await writeFile(
      path.join(tasksDirPath, 'TASK-003-third.md'),
      '---\nid: TASK-003\ntitle: 三番目のタスク\nstatus: ready\n---\n',
      'utf-8'
    )

    const entries = await rebuildTaskIndex(db, tasksDirPath)

    expect(entries.map((entry) => entry.taskId)).toEqual(['TASK-003'])
  })

  it('異常系: Front Matterがないファイルが混在してもエラーにならず一覧に反映される', async () => {
    await writeFile(path.join(tasksDirPath, 'TASK-004-no-front-matter.md'), '# 本文のみ', 'utf-8')

    const entries = await rebuildTaskIndex(db, tasksDirPath)

    expect(entries).toEqual([
      {
        taskId: 'TASK-004',
        filePath: 'TASK-004-no-front-matter.md',
        title: 'TASK-004-no-front-matter.md',
        status: 'backlog',
        priority: null,
        phase: null,
        dueDate: null,
        updatedAt: entries[0]?.updatedAt
      }
    ])
  })

  it('異常系: tasksディレクトリが存在しない場合は空配列を返す（エラーにならない）', async () => {
    const missingDirPath = path.join(workDir, 'does-not-exist')

    const entries = await rebuildTaskIndex(db, missingDirPath)

    expect(entries).toEqual([])
  })
})
