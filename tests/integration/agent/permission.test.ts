import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyApprovedPatches } from '../../../src/main/agent/patch-apply'
import { canApplyFileEdits } from '../../../src/main/agent/permission'
import { openHistoryDb, type HistoryDb } from '../../../src/main/db/history-db'

describe('canApplyFileEdits（TASK-046の単体テスト）', () => {
  it('正常系: ask-before-editモードは編集適用を許可する', () => {
    expect(canApplyFileEdits('ask-before-edit')).toBe(true)
  })

  it('異常系: read-onlyモードは編集適用を許可しない', () => {
    expect(canApplyFileEdits('read-only')).toBe(false)
  })
})

describe('applyApprovedPatches（TASK-046の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let db: HistoryDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-patch-apply-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    db = openHistoryDb(projectRootPath)
    await writeFile(path.join(projectRootPath, 'note.md'), '# Before', 'utf-8')
  })

  afterEach(async () => {
    db.close()
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: ask-before-editモードで承認済みパッチが適用され、前後のチェックポイントが記録される', async () => {
    const result = await applyApprovedPatches(db, 'ask-before-edit', {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: 'TASK-001',
      patches: [{ relativePath: 'note.md', newContent: '# After' }]
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return

    const content = await readFile(path.join(projectRootPath, 'note.md'), 'utf-8')
    expect(content).toBe('# After')

    const rows = db.prepare('SELECT id, type FROM checkpoints ORDER BY created_at ASC').all() as {
      id: string
      type: string
    }[]
    expect(rows.map((row) => row.type)).toEqual(['before_ai_edit', 'after_ai_edit'])
    expect(rows.map((row) => row.id)).toEqual([result.beforeCheckpointId, result.afterCheckpointId])
  })

  it('異常系: read-onlyモードでは承認済みパッチであっても反映されない', async () => {
    const result = await applyApprovedPatches(db, 'read-only', {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: null,
      patches: [{ relativePath: 'note.md', newContent: '# After' }]
    })

    expect(result).toEqual({ ok: false, reason: 'PERMISSION_DENIED' })

    const content = await readFile(path.join(projectRootPath, 'note.md'), 'utf-8')
    expect(content).toBe('# Before')

    const countRow = db.prepare('SELECT COUNT(*) AS count FROM checkpoints').get() as {
      count: number
    }
    expect(countRow.count).toBe(0)
  })

  it('異常系: 保護パスへの変更提案は拒否され、ファイルは変更されない', async () => {
    await writeFile(path.join(projectRootPath, '.env'), 'SECRET=1', 'utf-8')

    const result = await applyApprovedPatches(db, 'ask-before-edit', {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: null,
      patches: [{ relativePath: '.env', newContent: 'SECRET=2' }]
    })

    expect(result).toEqual({ ok: false, reason: 'PROTECTED_PATH', relativePath: '.env' })

    const content = await readFile(path.join(projectRootPath, '.env'), 'utf-8')
    expect(content).toBe('SECRET=1')

    const countRow = db.prepare('SELECT COUNT(*) AS count FROM checkpoints').get() as {
      count: number
    }
    expect(countRow.count).toBe(0)
  })

  it('異常系: プロジェクト外パスへの変更提案はOUTSIDE_ROOTで拒否される', async () => {
    const result = await applyApprovedPatches(db, 'ask-before-edit', {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: null,
      patches: [{ relativePath: '../../etc/passwd', newContent: 'x' }]
    })

    expect(result).toEqual({
      ok: false,
      reason: 'OUTSIDE_ROOT',
      relativePath: '../../etc/passwd'
    })
  })

  it('異常系: パッチが0件の場合はNO_PATCHESで拒否される', async () => {
    const result = await applyApprovedPatches(db, 'ask-before-edit', {
      rootPath: projectRootPath,
      projectId: 'project-001',
      taskId: null,
      patches: []
    })

    expect(result).toEqual({ ok: false, reason: 'NO_PATCHES' })
  })
})
