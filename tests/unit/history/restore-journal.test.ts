import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createRestoreJournal,
  readRestoreJournal,
  transitionRestoreJournal,
  updateRestoreJournalFileState,
  writeRestoreJournal
} from '../../../src/main/history/restore-journal'

describe('createRestoreJournal / transitionRestoreJournal（TASK-047の単体テスト）', () => {
  it('正常系: 初期状態はpreparingで、対象ファイルがapplied:false・stagingPath:nullで記録される', () => {
    const journal = createRestoreJournal({
      operationId: 'op-001',
      targetRelativePaths: ['a.md', 'b.md'],
      now: '2026-07-27T00:00:00.000Z'
    })

    expect(journal.status).toBe('preparing')
    expect(journal.files).toEqual([
      { relativePath: 'a.md', applied: false, stagingPath: null },
      { relativePath: 'b.md', applied: false, stagingPath: null }
    ])
  })

  it('正常系: preparing→ready→applying→completedの順序どおりの遷移が記録される', () => {
    let journal = createRestoreJournal({ operationId: 'op-001', targetRelativePaths: ['a.md'] })

    const toReady = transitionRestoreJournal(journal, 'ready', '2026-07-27T00:01:00.000Z')
    expect(toReady).toEqual({
      ok: true,
      journal: { ...journal, status: 'ready', updatedAt: '2026-07-27T00:01:00.000Z' }
    })
    journal = toReady.ok ? toReady.journal : journal

    const toApplying = transitionRestoreJournal(journal, 'applying', '2026-07-27T00:02:00.000Z')
    expect(toApplying.ok).toBe(true)
    journal = toApplying.ok ? toApplying.journal : journal
    expect(journal.status).toBe('applying')

    const toCompleted = transitionRestoreJournal(journal, 'completed', '2026-07-27T00:03:00.000Z')
    expect(toCompleted).toEqual({
      ok: true,
      journal: { ...journal, status: 'completed', updatedAt: '2026-07-27T00:03:00.000Z' }
    })
  })

  it('正常系: applyingからrolling_back経由でrolled_backへ遷移できる', () => {
    let journal = createRestoreJournal({ operationId: 'op-001', targetRelativePaths: ['a.md'] })
    journal = (transitionRestoreJournal(journal, 'ready') as { ok: true; journal: typeof journal })
      .journal
    journal = (
      transitionRestoreJournal(journal, 'applying') as { ok: true; journal: typeof journal }
    ).journal

    const toRollingBack = transitionRestoreJournal(journal, 'rolling_back')
    expect(toRollingBack.ok).toBe(true)
    if (!toRollingBack.ok) return

    const toRolledBack = transitionRestoreJournal(toRollingBack.journal, 'rolled_back')
    expect(toRolledBack.ok).toBe(true)
    if (!toRolledBack.ok) return
    expect(toRolledBack.journal.status).toBe('rolled_back')
  })

  it('異常系: preparingからcompletedへの直接遷移は拒否され、journalは変更されない', () => {
    const journal = createRestoreJournal({ operationId: 'op-001', targetRelativePaths: ['a.md'] })

    const result = transitionRestoreJournal(journal, 'completed')

    expect(result).toEqual({ ok: false, reason: 'INVALID_TRANSITION' })
  })

  it('異常系: completed到達後は以降の遷移がすべて拒否される（終端状態）', () => {
    let journal = createRestoreJournal({ operationId: 'op-001', targetRelativePaths: ['a.md'] })
    journal = (transitionRestoreJournal(journal, 'ready') as { ok: true; journal: typeof journal })
      .journal
    journal = (
      transitionRestoreJournal(journal, 'applying') as { ok: true; journal: typeof journal }
    ).journal
    journal = (
      transitionRestoreJournal(journal, 'completed') as { ok: true; journal: typeof journal }
    ).journal

    const result = transitionRestoreJournal(journal, 'ready')

    expect(result).toEqual({ ok: false, reason: 'INVALID_TRANSITION' })
  })

  it('正常系: 対象ファイルごとの適用状態・ステージングパスを個別に更新できる', () => {
    const journal = createRestoreJournal({
      operationId: 'op-001',
      targetRelativePaths: ['a.md', 'b.md']
    })

    const updated = updateRestoreJournalFileState(
      journal,
      'b.md',
      { applied: true, stagingPath: '/tmp/staging/b.md' },
      '2026-07-27T00:05:00.000Z'
    )

    expect(updated.files).toEqual([
      { relativePath: 'a.md', applied: false, stagingPath: null },
      { relativePath: 'b.md', applied: true, stagingPath: '/tmp/staging/b.md' }
    ])
    expect(updated.updatedAt).toBe('2026-07-27T00:05:00.000Z')
  })
})

describe('writeRestoreJournal / readRestoreJournal（TASK-047の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-restore-journal-test-'))
    projectRootPath = path.join(workDir, 'my-project')
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 書き込んだjournalを読み戻すと同じ内容が得られる', async () => {
    const journal = createRestoreJournal({
      operationId: 'op-001',
      targetRelativePaths: ['a.md'],
      now: '2026-07-27T00:00:00.000Z'
    })

    await writeRestoreJournal(projectRootPath, journal)
    const readBack = await readRestoreJournal(projectRootPath, 'op-001')

    expect(readBack).toEqual(journal)
  })

  it('異常系: 存在しないoperationIdの読込はENOENTで失敗する', async () => {
    await expect(readRestoreJournal(projectRootPath, 'does-not-exist')).rejects.toThrow()
  })
})
