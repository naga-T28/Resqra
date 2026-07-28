import { describe, expect, it } from 'vitest'
import { createTaskTemplate } from '../../../src/main/task/template'

describe('createTaskTemplate（TASK-023、TASK-037でのFront Matter付与修正）', () => {
  it('正常系: 先頭にid/title/status/createdを含むFront Matterが付与される', () => {
    const content = createTaskTemplate({
      id: 'TASK-041',
      title: '新規タスク',
      status: 'backlog',
      created: '2026-07-27'
    })

    expect(content.startsWith('---\n')).toBe(true)
    expect(content).toContain('id: TASK-041\n')
    expect(content).toContain('title: 新規タスク\n')
    expect(content).toContain('status: backlog\n')
    expect(content).toContain('created: 2026-07-27\n')
  })

  it('正常系: Front Matterに続けてrequirements.md 10.2節の標準本文セクションが含まれる', () => {
    const content = createTaskTemplate({
      id: 'TASK-041',
      title: '新規タスク',
      status: 'backlog',
      created: '2026-07-27'
    })

    expect(content).toContain('# TASK-041 新規タスク')
    expect(content).toContain('## 目的')
    expect(content).toContain('## 作業結果')
    expect(content).toContain('## 次のタスク')
  })
})
