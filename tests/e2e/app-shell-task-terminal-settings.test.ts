import { mkdir, mkdtemp, rm } from 'node:fs/promises'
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
): Promise<void> {
  await window.getByLabel('プロジェクト名').fill(projectName)
  await window.getByLabel('ルートフォルダ').fill(projectRootPath)
  await window.getByRole('button', { name: '登録' }).click()

  const listItem = window.locator('[data-testid="project-list-item"]', { hasText: projectName })
  await expect(listItem).toBeVisible()
  await listItem.click()
  await expect(listItem).toHaveAttribute('aria-current', 'true')
}

async function deleteProject(window: Page, projectName: string): Promise<void> {
  await window.locator('[data-testid="sidebar-tab-project"]').click()
  const listItem = window.locator('[data-testid="project-list-item"]', { hasText: projectName })
  await listItem.getByRole('button', { name: '削除' }).click()
  await expect(listItem).toHaveCount(0)
}

test.describe('AppShell統合：タスクタブ + ターミナル・設定への導線（TASK-042）', () => {
  test('「タスク」タブからTASK作成・開始ができ、ターミナル・設定を開閉できる', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-task-tab-'))
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-042 Task Tab Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-task"]').click()
      await expect(window.locator('[data-testid="task-panel"]')).toBeVisible()

      await window.getByRole('button', { name: '新規TASK作成' }).click()
      await expect(window.locator('[data-testid="create-task-suggested-id"]')).toHaveText(
        'TASK-001'
      )

      const createTaskOverlay = window.locator('[data-testid="create-task-overlay"]')
      await createTaskOverlay.locator('[data-testid="create-task-title"]').fill('E2Eテストタスク')
      await createTaskOverlay.locator('[data-testid="create-task-slug"]').fill('e2e-test-task')
      await createTaskOverlay.getByRole('button', { name: '作成', exact: true }).click()
      await expect(createTaskOverlay.locator('[data-testid="create-task-success"]')).toBeVisible()
      await createTaskOverlay.getByRole('button', { name: '閉じる' }).click()
      await expect(createTaskOverlay).toHaveCount(0)

      const taskEntry = window.locator('[data-testid="task-list-entry"]', {
        hasText: 'TASK-001'
      })
      await expect(taskEntry).toBeVisible()
      await expect(taskEntry).toHaveAttribute('data-status', 'backlog')

      await taskEntry.locator('[data-testid="task-list-entry-label"]').click()
      const startTaskOverlay = window.locator('[data-testid="start-task-overlay"]')
      const startWizard = startTaskOverlay.locator('[data-testid="start-task-wizard"]')
      await expect(startWizard).toBeVisible()
      await startWizard.getByRole('button', { name: '承認してTASKを開始' }).click()
      await expect(startWizard.locator('[data-testid="start-task-started-message"]')).toBeVisible()
      await startTaskOverlay.getByRole('button', { name: '閉じる' }).click()
      await expect(startTaskOverlay).toHaveCount(0)

      await expect(
        window.locator('[data-testid="task-list-entry"]', { hasText: 'TASK-001' })
      ).toHaveAttribute('data-status', 'in_progress')

      await window.getByRole('button', { name: 'ターミナル' }).click()
      const terminalOverlay = window.locator('[data-testid="terminal-overlay"]')
      await expect(terminalOverlay).toBeVisible()
      await expect(terminalOverlay.locator('[data-testid="terminal-tabs"]')).toBeVisible()
      await terminalOverlay.getByRole('button', { name: '閉じる' }).click()
      await expect(terminalOverlay).toHaveCount(0)

      await window.getByRole('button', { name: '設定' }).click()
      const settingsOverlay = window.locator('[data-testid="settings-overlay"]')
      await expect(settingsOverlay).toBeVisible()
      await expect(window.locator('[data-testid="global-settings-view"]')).toBeVisible()
      await settingsOverlay.getByRole('button', { name: '閉じる' }).click()
      await expect(settingsOverlay).toHaveCount(0)
    } finally {
      // アサーション失敗時も、共有される`app-db.json`に登録済みプロジェクトを
      // 残さないよう可能な限り削除を試みる（失敗時は元のテスト失敗を優先する）。
      await deleteProject(window, 'TASK-042 Task Tab Project').catch(() => undefined)
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: プロジェクト未選択の状態でターミナルボタンを押してもオーバーレイは開かない', async () => {
    const { app, window, userDataDir } = await launchApp()

    try {
      await expect(window.locator('[data-testid="left-sidebar"]')).toBeVisible()
      await window.getByRole('button', { name: 'ターミナル' }).click()
      await expect(window.locator('[data-testid="terminal-overlay"]')).toHaveCount(0)
    } finally {
      await app.close()
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
