import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDb, type AppDb } from '../../../src/main/db/app-db'
import { registerProject } from '../../../src/main/project/register'
import {
  createActiveProjectStore,
  type ProjectSwitchedEvent
} from '../../../src/main/project/active-project'

describe('createActiveProjectStore（プロジェクト切替オーケストレーションの統合テスト）', () => {
  let workDir: string
  let appDb: AppDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-switch-test-'))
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

  it('正常系: 登録済みプロジェクトへ切り替えるとアクティブプロジェクトIDが更新される', async () => {
    const projectA = await registerSampleProject('project-a')
    const store = createActiveProjectStore(appDb)

    expect(store.getActiveProjectId()).toBeNull()

    const result = await store.switchTo(projectA.id)

    expect(result).toEqual({
      ok: true,
      event: { previousProjectId: null, activeProjectId: projectA.id }
    })
    expect(store.getActiveProjectId()).toBe(projectA.id)
  })

  it('正常系: AからBへ切り替えるとproject:switchedイベントが購読側へ届く', async () => {
    const projectA = await registerSampleProject('project-a')
    const projectB = await registerSampleProject('project-b')
    const store = createActiveProjectStore(appDb)
    const receivedEvents: ProjectSwitchedEvent[] = []
    store.onSwitched((event) => receivedEvents.push(event))

    await store.switchTo(projectA.id)
    const result = await store.switchTo(projectB.id)

    expect(result).toEqual({
      ok: true,
      event: { previousProjectId: projectA.id, activeProjectId: projectB.id }
    })
    expect(store.getActiveProjectId()).toBe(projectB.id)
    expect(receivedEvents).toEqual([
      { previousProjectId: null, activeProjectId: projectA.id },
      { previousProjectId: projectA.id, activeProjectId: projectB.id }
    ])
  })

  it('正常系: 購読解除後はイベントを受け取らない', async () => {
    const projectA = await registerSampleProject('project-a')
    const store = createActiveProjectStore(appDb)
    const receivedEvents: ProjectSwitchedEvent[] = []
    const unsubscribe = store.onSwitched((event) => receivedEvents.push(event))

    unsubscribe()
    await store.switchTo(projectA.id)

    expect(receivedEvents).toEqual([])
  })

  it('異常系: 切替の途中で別プロジェクトへの誤書込が発生しないよう、並行な切替は発生順に直列化される', async () => {
    const projectA = await registerSampleProject('project-a')
    const projectB = await registerSampleProject('project-b')
    const store = createActiveProjectStore(appDb)
    const receivedEvents: ProjectSwitchedEvent[] = []
    store.onSwitched((event) => receivedEvents.push(event))

    const [resultA, resultB] = await Promise.all([
      store.switchTo(projectA.id),
      store.switchTo(projectB.id)
    ])

    expect(resultA).toEqual({
      ok: true,
      event: { previousProjectId: null, activeProjectId: projectA.id }
    })
    expect(resultB).toEqual({
      ok: true,
      event: { previousProjectId: projectA.id, activeProjectId: projectB.id }
    })
    expect(store.getActiveProjectId()).toBe(projectB.id)
    expect(receivedEvents).toEqual([
      { previousProjectId: null, activeProjectId: projectA.id },
      { previousProjectId: projectA.id, activeProjectId: projectB.id }
    ])
  })

  it('異常系: 未登録のプロジェクトIDへ切り替えようとするとPROJECT_NOT_FOUNDが返り、状態は変化しない', async () => {
    const projectA = await registerSampleProject('project-a')
    const store = createActiveProjectStore(appDb)
    await store.switchTo(projectA.id)
    const receivedEvents: ProjectSwitchedEvent[] = []
    store.onSwitched((event) => receivedEvents.push(event))

    const result = await store.switchTo('does-not-exist')

    expect(result).toEqual({ ok: false, reason: 'PROJECT_NOT_FOUND' })
    expect(store.getActiveProjectId()).toBe(projectA.id)
    expect(receivedEvents).toEqual([])
  })
})
