import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDb, type AppDb } from '../../../src/main/db/app-db'
import { registerProject } from '../../../src/main/project/register'
import { createConfigStore, EMPTY_PROJECT_CONFIG } from '../../../src/main/project/config-store'

describe('プロジェクト設定ファイルの読み書きとポータビリティ（統合テスト）', () => {
  let workDir: string
  let appDb: AppDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-config-portability-test-'))
    appDb = createAppDb(path.join(workDir, 'app-db.json'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: .researchflow/を持たない既存フォルダを開いてもエラーにならない', async () => {
    const existingProjectPath = path.join(workDir, 'existing-research-folder')
    await mkdir(existingProjectPath, { recursive: true })

    const store = createConfigStore(existingProjectPath)

    await expect(store.readConfig()).resolves.toEqual(EMPTY_PROJECT_CONFIG)
  })

  it('正常系: プロジェクト登録を実行すると、対象フォルダに.researchflow/config.jsonが作成される', async () => {
    const projectRootPath = path.join(workDir, 'my-research-project')
    await mkdir(projectRootPath, { recursive: true })

    const result = await registerProject(
      {
        name: 'My Research Project',
        rootPath: projectRootPath,
        description: 'テスト用プロジェクト',
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true,
        primaryManagementFilePaths: ['PROGRESS.md']
      },
      appDb
    )

    expect(result.ok).toBe(true)

    const config = await createConfigStore(projectRootPath).readConfig()
    expect(config.name).toBe('My Research Project')
    expect(config.description).toBe('テスト用プロジェクト')
    expect(config.primaryManagementFilePaths).toEqual(['PROGRESS.md'])
  })

  it('異常系: 登録内容に秘密値らしき文字列が含まれる場合、登録全体が拒否されアプリ全体設定DBにも保存されない', async () => {
    const projectRootPath = path.join(workDir, 'suspicious-project')
    await mkdir(projectRootPath, { recursive: true })

    const result = await registerProject(
      {
        name: 'Suspicious Project',
        rootPath: projectRootPath,
        description: 'sk-' + 'a'.repeat(40),
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true
      },
      appDb
    )

    expect(result).toEqual({ ok: false, reason: 'CONFIG_SECRET_VALUE_DETECTED' })
    expect(await appDb.listProjects()).toHaveLength(0)
  })
})
