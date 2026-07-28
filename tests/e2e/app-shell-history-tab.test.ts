import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import path from 'node:path'
import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import type { ResqraApi } from '../../src/preload'

// tsconfig.node.json（このテストファイルが属するプロジェクト）はDOM libを含まないため、
// `window`のグローバル型は存在しない。ブラウザ側で実行されるevaluateコールバック内では、
// 関数の外にある識別子を参照できない（Playwrightがコールバック本体のみをシリアライズして
// ブラウザへ送るため）ので、コールバック内で毎回`globalThis`をこの形でキャストする。
type ResqraGlobal = { resqra: ResqraApi }

const require = createRequire(__filename)
const electronExecutablePath = require('electron') as unknown as string
const mainEntry = path.join(__dirname, '../../out/main/index.js')

// ELECTRON_RUN_AS_NODE forces the Electron binary to behave as a plain Node.js
// process instead of the Electron app runtime, which breaks the launch. Some
// development shells set this globally, so it must be stripped explicitly here.
function launchEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) {
      env[key] = value
    }
  }
  return env
}

// 各テストに専用のuserDataDirを与え、`app-db.json`等をプロセス間で共有しないようにする
// （複数のE2Eテストを並列実行した際、共有ファイルへの同時書き込みで登録内容が失われる
// レースコンディションを防ぐため）。
async function launchApp(): Promise<{
  app: ElectronApplication
  window: Page
  userDataDir: string
}> {
  const userDataDir = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-userdata-'))
  const app = await electron.launch({
    executablePath: electronExecutablePath,
    args: [`--user-data-dir=${userDataDir}`, mainEntry],
    env: launchEnv()
  })
  const window = await app.firstWindow()
  await window.waitForLoadState('domcontentloaded')
  return { app, window, userDataDir }
}

async function registerAndSwitchToProject(
  window: Page,
  projectName: string,
  projectRootPath: string
): Promise<string> {
  await window.getByLabel('プロジェクト名').fill(projectName)
  await window.getByLabel('ルートフォルダ').fill(projectRootPath)
  await window.getByRole('button', { name: '登録' }).click()

  const listItem = window.locator('[data-testid="project-list-item"]', { hasText: projectName })
  await expect(listItem).toBeVisible()
  await listItem.click()
  await expect(listItem).toHaveAttribute('aria-current', 'true')

  return window.evaluate(async (name) => {
    const resqra = (globalThis as unknown as ResqraGlobal).resqra
    const result = await resqra.project.list()
    if (!result.ok) throw new Error(result.error.message)
    const project = result.data.projects.find((item) => item.name === name)
    if (!project) throw new Error('project not found')
    return project.id
  }, projectName)
}

async function deleteProject(window: Page, projectName: string): Promise<void> {
  await window.locator('[data-testid="sidebar-tab-project"]').click()
  const listItem = window.locator('[data-testid="project-list-item"]', { hasText: projectName })
  await listItem.getByRole('button', { name: '削除' }).click()
  await expect(listItem).toHaveCount(0)
}

test.describe('AppShell統合：履歴一覧・詳細UI（TASK-043）', () => {
  test('「履歴」タブでチェックポイント一覧・詳細・過去内容が確認できる', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-history-tab-'))
    await writeFile(path.join(projectRootPath, 'note.md'), 'Hello checkpoint', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      const projectId = await registerAndSwitchToProject(
        window,
        'TASK-043 History Tab Project',
        projectRootPath
      )

      const createResult = await window.evaluate(
        async ({ rootPath, projectId }) => {
          const resqra = (globalThis as unknown as ResqraGlobal).resqra
          return resqra.checkpoint.create({
            rootPath,
            projectId,
            title: 'E2Eチェックポイント',
            description: '説明',
            type: 'manual',
            taskId: null,
            researchSessionId: null,
            createdBy: 'user',
            changedRelativePaths: ['note.md']
          })
        },
        { rootPath: projectRootPath, projectId }
      )
      expect(createResult.ok).toBe(true)

      await window.locator('[data-testid="sidebar-tab-history"]').click()
      const historyEntry = window.locator('[data-testid="history-list-entry"]', {
        hasText: 'E2Eチェックポイント'
      })
      await expect(historyEntry).toBeVisible()

      await historyEntry.click()
      const detail = window.locator('[data-testid="checkpoint-detail"]')
      await expect(detail).toBeVisible()
      await expect(detail.locator('[data-testid="checkpoint-detail-title"]')).toHaveText(
        'E2Eチェックポイント'
      )
      await expect(detail.locator('[data-testid="checkpoint-detail-lines"]')).toContainText('+1')

      const fileEntry = detail.locator('[data-testid="checkpoint-detail-file-entry"]', {
        hasText: 'note.md'
      })
      await expect(fileEntry).toBeVisible()
      await fileEntry.getByRole('button', { name: 'note.md' }).click()
      await expect(detail.locator('[data-testid="checkpoint-detail-file-content"]')).toHaveText(
        'Hello checkpoint'
      )

      await deleteProject(window, 'TASK-043 History Tab Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: 存在しないTASK IDで絞り込むと一覧が空になりエラーにならない', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-history-tab-'))
    await writeFile(path.join(projectRootPath, 'note.md'), 'Hello checkpoint', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      const projectId = await registerAndSwitchToProject(
        window,
        'TASK-043 History Filter Project',
        projectRootPath
      )

      const createResult = await window.evaluate(
        async ({ rootPath, projectId }) => {
          const resqra = (globalThis as unknown as ResqraGlobal).resqra
          return resqra.checkpoint.create({
            rootPath,
            projectId,
            title: '絞り込みテスト用チェックポイント',
            description: '',
            type: 'manual',
            taskId: null,
            researchSessionId: null,
            createdBy: 'user',
            changedRelativePaths: ['note.md']
          })
        },
        { rootPath: projectRootPath, projectId }
      )
      expect(createResult.ok).toBe(true)

      await window.locator('[data-testid="sidebar-tab-history"]').click()
      await expect(window.locator('[data-testid="history-list-entry"]')).toHaveCount(1)

      await window.locator('[data-testid="history-list-task-filter"]').fill('TASK-999')
      await expect(window.locator('[data-testid="history-list-entry"]')).toHaveCount(0)
      await expect(window.locator('[data-testid="history-list"]')).toBeVisible()

      await deleteProject(window, 'TASK-043 History Filter Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
