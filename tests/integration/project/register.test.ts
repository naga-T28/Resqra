import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDb, type AppDb } from '../../../src/main/db/app-db'
import { registerProject } from '../../../src/main/project/register'
import { DEFAULT_PROTECTED_PATH_PATTERNS } from '../../../src/main/security/path-rules'

describe('registerProject（フォルダ登録からDBレコード作成までの統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  let appDb: AppDb

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-register-test-'))
    projectRootPath = path.join(workDir, 'my-research-project')
    await mkdir(projectRootPath, { recursive: true })
    appDb = createAppDb(path.join(workDir, 'app-db.json'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 既存フォルダを登録するとアプリ全体設定DBにProjectレコードが作成される', async () => {
    const result = await registerProject(
      {
        name: 'My Research Project',
        rootPath: projectRootPath,
        description: 'テスト用プロジェクト',
        color: '#336699',
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true,
        primaryManagementFilePaths: ['PROGRESS.md']
      },
      appDb
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.project.id).toBeTruthy()
    expect(result.project.name).toBe('My Research Project')
    expect(result.project.rootPath).toBe(projectRootPath)

    const storedProjects = await appDb.listProjects()
    expect(storedProjects).toHaveLength(1)
    expect(storedProjects[0]?.id).toBe(result.project.id)
  })

  it('正常系: 保護対象パスを省略するとTASK-006の既定候補が提案される', async () => {
    const result = await registerProject(
      {
        name: 'My Research Project',
        rootPath: projectRootPath,
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true
      },
      appDb
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.protectedPaths).toEqual([...DEFAULT_PROTECTED_PATH_PATTERNS])
  })

  it('異常系: rootPathが存在しない場合は登録が拒否される', async () => {
    const result = await registerProject(
      {
        name: 'Missing Project',
        rootPath: path.join(workDir, 'does-not-exist'),
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true
      },
      appDb
    )

    expect(result).toEqual({ ok: false, reason: 'ROOT_PATH_NOT_FOUND' })
    expect(await appDb.listProjects()).toHaveLength(0)
  })

  it('異常系: rootPathがファイルでディレクトリでない場合は登録が拒否される', async () => {
    const filePath = path.join(workDir, 'not-a-directory.txt')
    await mkdir(path.dirname(filePath), { recursive: true })
    const { writeFile } = await import('node:fs/promises')
    await writeFile(filePath, 'not a directory', 'utf-8')

    const result = await registerProject(
      {
        name: 'File Project',
        rootPath: filePath,
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true
      },
      appDb
    )

    expect(result).toEqual({ ok: false, reason: 'ROOT_PATH_NOT_DIRECTORY' })
  })

  it('異常系: 主要管理ファイルのパスがrootPath外へのパストラバーサルを含む場合は登録が拒否される（TASK-005のガード経由）', async () => {
    const result = await registerProject(
      {
        name: 'Traversal Project',
        rootPath: projectRootPath,
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true,
        primaryManagementFilePaths: ['../../etc/passwd']
      },
      appDb
    )

    expect(result).toEqual({ ok: false, reason: 'PATH_TRAVERSAL_DETECTED' })
    expect(await appDb.listProjects()).toHaveLength(0)
  })

  it('異常系: 保護対象パスがrootPath外へのパストラバーサルを含む場合は登録が拒否される（TASK-005のガード経由）', async () => {
    const result = await registerProject(
      {
        name: 'Traversal Project',
        rootPath: projectRootPath,
        defaultAgent: 'claude-code-cli',
        useBuiltInHistory: true,
        protectedPaths: ['../outside-secrets/**']
      },
      appDb
    )

    expect(result).toEqual({ ok: false, reason: 'PATH_TRAVERSAL_DETECTED' })
  })
})
