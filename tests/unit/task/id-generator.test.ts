import { describe, expect, it } from 'vitest'
import {
  extractTaskId,
  isDuplicateTaskId,
  suggestNextTaskId
} from '../../../src/main/task/id-generator'

describe('suggestNextTaskId（TASK ID自動提案）', () => {
  it('正常系: 連番のファイル名一覧から、最大値の次のIDを提案する', () => {
    expect(suggestNextTaskId(['TASK-001-a.md', 'TASK-003-b.md'])).toBe('TASK-004')
  })

  it('正常系: 歯抜け（欠番）があっても最大値の次のIDを提案する（欠番は埋めない）', () => {
    expect(suggestNextTaskId(['TASK-001-a.md', 'TASK-005-c.md'])).toBe('TASK-006')
  })

  it('境界値: 既存TASKファイルが0件の場合はTASK-001を提案する', () => {
    expect(suggestNextTaskId([])).toBe('TASK-001')
  })

  it('異常系: TASK形式でないファイル名は無視して採番する', () => {
    expect(suggestNextTaskId(['README.md', 'TASK-002-b.md', 'notes.txt'])).toBe('TASK-003')
  })
})

describe('isDuplicateTaskId（重複ID検知）', () => {
  it('正常系: 既存TASKと重複していない場合はfalseを返す', () => {
    expect(isDuplicateTaskId('TASK-004', ['TASK-001-a.md', 'TASK-003-b.md'])).toBe(false)
  })

  it('異常系: 既に存在するIDを指定すると重複と判定される', () => {
    expect(isDuplicateTaskId('TASK-003', ['TASK-001-a.md', 'TASK-003-b.md'])).toBe(true)
  })

  it('境界値: 既存TASKファイルが0件の場合は常にfalseを返す', () => {
    expect(isDuplicateTaskId('TASK-001', [])).toBe(false)
  })
})

describe('extractTaskId（ファイル名からのID抽出）', () => {
  it('正常系: 標準的なファイル名からTASK IDを抽出できる', () => {
    expect(extractTaskId('TASK-012-config-store.md')).toBe('TASK-012')
  })

  it('異常系: TASK形式でないファイル名はnullを返す', () => {
    expect(extractTaskId('README.md')).toBeNull()
  })
})
