import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDb, type AppDb } from '../../../src/main/db/app-db'
import { registerProject } from '../../../src/main/project/register'
import { listProjects } from '../../../src/main/project/list'
import { deleteProject } from '../../../src/main/project/delete'

describe('listProjects / deleteProject（複数プロジェクト登録後の一覧・削除の統合テスト）', () => {
  let workDir: string
  let appDb: AppDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-list-test-'))
    appDb = createAppDb(path.join(workDir, 'app-db.json'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  async function registerSampleProject(name: string) {
    const rootPath = path.join(workDir, name)
    await mkdir(rootPath, { recursive: true })
    const result = await registerProject(
      { name, rootPath, defaultAgent: 'claude-code-cli', useBuiltInHistory: true },
      appDb
    )
    if (!result.ok) {
      throw new Error(`failed to register sample project: ${result.reason}`)
    }
    return result.project
  }

  it('正常系: 2件以上のプロジェクトを登録すると両方が一覧に表示される', async () => {
    const first = await registerSampleProject('project-a')
    const second = await registerSampleProject('project-b')

    const list = await listProjects(appDb)

    expect(list).toHaveLength(2)
    expect(list.map((item) => item.id).sort()).toEqual([first.id, second.id].sort())
    expect(list[0]).toEqual({
      id: expect.any(String),
      name: expect.any(String),
      rootPath: expect.any(String),
      description: expect.any(String),
      updatedAt: expect.any(String)
    })
  })

  it('正常系: 一覧は登録件数0でも空配列を返す', async () => {
    expect(await listProjects(appDb)).toEqual([])
  })

  it('正常系: 1件を削除するとアプリ内の一覧から消えるが、研究フォルダ自体は残る', async () => {
    const first = await registerSampleProject('project-a')
    const second = await registerSampleProject('project-b')

    const result = await deleteProject(first.id, appDb)

    expect(result).toEqual({ ok: true, id: first.id })

    const list = await listProjects(appDb)
    expect(list).toHaveLength(1)
    expect(list[0]?.id).toBe(second.id)

    const rootStat = await stat(first.rootPath)
    expect(rootStat.isDirectory()).toBe(true)
  })

  it('異常系: 存在しないidを削除するとPROJECT_NOT_FOUNDが返り、一覧は変化しない', async () => {
    await registerSampleProject('project-a')

    const result = await deleteProject('does-not-exist', appDb)

    expect(result).toEqual({ ok: false, reason: 'PROJECT_NOT_FOUND' })
    expect(await listProjects(appDb)).toHaveLength(1)
  })
})
