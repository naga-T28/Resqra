import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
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

test.describe('AppShell統合：タスクタブからのTASK完了（TASK-069）', () => {
  test('開始済みTASKを「完了する」操作から完了させると一覧のstatusがdoneになる', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-task-completion-'))
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    await writeFile(path.join(projectRootPath, 'note.md'), '# Initial content', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-069 Completion Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-task"]').click()
      await window.getByRole('button', { name: '新規TASK作成' }).click()
      const createTaskOverlay = window.locator('[data-testid="create-task-overlay"]')
      await createTaskOverlay.locator('[data-testid="create-task-title"]').fill('E2E完了テスト')
      await createTaskOverlay.locator('[data-testid="create-task-slug"]').fill('e2e-completion')
      await createTaskOverlay.getByRole('button', { name: '作成', exact: true }).click()
      await expect(createTaskOverlay.locator('[data-testid="create-task-success"]')).toBeVisible()
      await createTaskOverlay.getByRole('button', { name: '閉じる' }).click()

      const taskEntry = window.locator('[data-testid="task-list-entry"]', { hasText: 'TASK-001' })
      await expect(taskEntry).toBeVisible()

      await taskEntry.locator('[data-testid="task-list-entry-label"]').click()
      const startTaskOverlay = window.locator('[data-testid="start-task-overlay"]')
      await startTaskOverlay.getByRole('button', { name: '承認してTASKを開始' }).click()
      await startTaskOverlay.getByRole('button', { name: '閉じる' }).click()
      await expect(taskEntry).toHaveAttribute('data-status', 'in_progress')

      await writeFile(path.join(projectRootPath, 'note.md'), '# Updated content', 'utf-8')

      await taskEntry.locator('[data-testid="task-list-complete-button"]').click()
      const completeOverlay = window.locator('[data-testid="complete-task-overlay"]')
      const wizard = completeOverlay.locator('[data-testid="complete-task-wizard"]')
      await expect(wizard).toBeVisible()
      await expect(wizard.locator('[data-testid="complete-task-diff-preview"]')).toContainText(
        'note.md',
        { timeout: 5000 }
      )

      await wizard
        .locator('[data-testid="complete-task-incomplete-reason"]')
        .fill('E2Eテストのため未達のまま完了')
      await wizard.getByRole('button', { name: '完了する' }).click()
      await expect(wizard.locator('[data-testid="complete-task-completed-message"]')).toBeVisible()
      await completeOverlay.getByRole('button', { name: '閉じる' }).click()
      await expect(completeOverlay).toHaveCount(0)

      await expect(
        window.locator('[data-testid="task-list-entry"]', { hasText: 'TASK-001' })
      ).toHaveAttribute('data-status', 'done')

      await deleteProject(window, 'TASK-069 Completion Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: 完了条件未達理由が未入力のままでは完了ボタンが無効のまま', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-task-completion-'))
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-069 Incomplete Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-task"]').click()
      await window.getByRole('button', { name: '新規TASK作成' }).click()
      const createTaskOverlay = window.locator('[data-testid="create-task-overlay"]')
      await createTaskOverlay.locator('[data-testid="create-task-title"]').fill('E2E未達テスト')
      await createTaskOverlay.locator('[data-testid="create-task-slug"]').fill('e2e-incomplete')
      await createTaskOverlay.getByRole('button', { name: '作成', exact: true }).click()
      await expect(createTaskOverlay.locator('[data-testid="create-task-success"]')).toBeVisible()
      await createTaskOverlay.getByRole('button', { name: '閉じる' }).click()

      const taskEntry = window.locator('[data-testid="task-list-entry"]', { hasText: 'TASK-001' })
      await taskEntry.locator('[data-testid="task-list-entry-label"]').click()
      const startTaskOverlay = window.locator('[data-testid="start-task-overlay"]')
      await startTaskOverlay.getByRole('button', { name: '承認してTASKを開始' }).click()
      await startTaskOverlay.getByRole('button', { name: '閉じる' }).click()

      await taskEntry.locator('[data-testid="task-list-complete-button"]').click()
      const wizard = window.locator('[data-testid="complete-task-wizard"]')
      await expect(wizard).toBeVisible()

      await expect(wizard.getByRole('button', { name: '完了する' })).toBeDisabled()

      await deleteProject(window, 'TASK-069 Incomplete Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
