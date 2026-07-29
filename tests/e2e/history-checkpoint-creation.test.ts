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

const require = createRequire(__filename)
const electronExecutablePath = require('electron') as unknown as string
const mainEntry = path.join(__dirname, '../../out/main/index.js')

function launchEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) {
      env[key] = value
    }
  }
  return env
}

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

test.describe('AppShell統合：履歴タブからのチェックポイント作成（TASK-068）', () => {
  test('変更ファイルを検知した状態でチェックポイントを作成すると履歴一覧に反映される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-checkpoint-create-'))
    const notePath = path.join(projectRootPath, 'note.md')
    await writeFile(notePath, '# Initial content', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(
        window,
        'TASK-068 Checkpoint Create Project',
        projectRootPath
      )

      await window.locator('[data-testid="sidebar-tab-history"]').click()
      await expect(window.locator('[data-testid="history-list"]')).toBeVisible()

      const createButton = window.locator('[data-testid="history-list-create-checkpoint-button"]')
      await expect(createButton).toBeEnabled()

      await writeFile(notePath, '# Updated content', 'utf-8')

      await createButton.click()

      const overlay = window.locator('[data-testid="create-checkpoint-overlay"]')
      await expect(overlay).toBeVisible()
      const fileList = overlay.locator('[data-testid="create-checkpoint-file-list"]')
      await expect(fileList).toContainText('note.md', { timeout: 5000 })

      await overlay.locator('[data-testid="create-checkpoint-title"]').fill('E2Eチェックポイント')
      await overlay.locator('[data-testid="create-checkpoint-title"]').press('Tab')
      await overlay.getByRole('button', { name: 'チェックポイントを作成' }).click()

      await expect(overlay.locator('[data-testid="create-checkpoint-success"]')).toBeVisible()
      await overlay.getByRole('button', { name: '閉じる' }).click()
      await expect(overlay).toHaveCount(0)

      const historyEntry = window.locator('[data-testid="history-list-entry"]', {
        hasText: 'E2Eチェックポイント'
      })
      await expect(historyEntry).toBeVisible()

      await deleteProject(window, 'TASK-068 Checkpoint Create Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: 変更ファイルがない状態では作成ボタンからダイアログを開いても作成が抑止される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-checkpoint-create-'))
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-068 No Changes Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-history"]').click()
      const createButton = window.locator('[data-testid="history-list-create-checkpoint-button"]')
      await expect(createButton).toBeEnabled()
      await createButton.click()

      const overlay = window.locator('[data-testid="create-checkpoint-overlay"]')
      await expect(overlay).toBeVisible()
      await expect(overlay.locator('[data-testid="create-checkpoint-no-changes"]')).toBeVisible()
      await expect(overlay.getByRole('button', { name: 'チェックポイントを作成' })).toBeDisabled()

      await deleteProject(window, 'TASK-068 No Changes Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
