import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

async function createCheckpointViaUi(
  window: Page,
  notePath: string,
  updatedContent: string,
  title: string
): Promise<void> {
  const createButton = window.locator('[data-testid="history-list-create-checkpoint-button"]')
  await expect(createButton).toBeEnabled()

  await writeFile(notePath, updatedContent, 'utf-8')

  await createButton.click()
  const overlay = window.locator('[data-testid="create-checkpoint-overlay"]')
  await expect(overlay).toBeVisible()
  const fileList = overlay.locator('[data-testid="create-checkpoint-file-list"]')
  await expect(fileList).toContainText('note.md', { timeout: 5000 })

  await overlay.locator('[data-testid="create-checkpoint-title"]').fill(title)
  await overlay.locator('[data-testid="create-checkpoint-title"]').press('Tab')
  await overlay.getByRole('button', { name: 'チェックポイントを作成' }).click()
  await expect(overlay.locator('[data-testid="create-checkpoint-success"]')).toBeVisible()
  await overlay.getByRole('button', { name: '閉じる' }).click()
  await expect(overlay).toHaveCount(0)
}

test.describe('AppShell統合：履歴詳細からの単一ファイル復元（TASK-062）', () => {
  test('チェックポイント時点への復元を実行すると、ファイル内容が実際に置き換わり退避チェックポイントが作成される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-restore-single-'))
    const notePath = path.join(projectRootPath, 'note.md')
    await writeFile(notePath, '# Initial content', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-062 Restore Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-history"]').click()
      await expect(window.locator('[data-testid="history-list"]')).toBeVisible()

      await createCheckpointViaUi(
        window,
        notePath,
        '# Checkpoint content',
        '復元対象チェックポイント'
      )

      // チェックポイント作成後、さらにファイルを変更する（復元で元に戻ることを確認するため）
      await writeFile(notePath, '# Further changed content', 'utf-8')

      const historyEntry = window.locator('[data-testid="history-list-entry"]', {
        hasText: '復元対象チェックポイント'
      })
      await expect(historyEntry).toBeVisible()
      await historyEntry.click()

      const detail = window.locator('[data-testid="checkpoint-detail"]')
      await expect(detail).toBeVisible()
      const fileEntry = detail.locator('[data-testid="checkpoint-detail-file-entry"]', {
        hasText: 'note.md'
      })
      await expect(fileEntry).toBeVisible()
      await fileEntry.locator('[data-testid="checkpoint-detail-restore-button"]').click()

      const restoreOverlay = window.locator('[data-testid="restore-confirm-overlay"]')
      await expect(restoreOverlay).toBeVisible()
      const restoreDialog = restoreOverlay.locator('[data-testid="restore-confirm-dialog"]')
      await expect(restoreDialog.locator('[data-testid="restore-confirm-diff"]')).toBeVisible()

      await restoreDialog.locator('[data-testid="restore-confirm-execute"]').click()
      await expect(restoreDialog.locator('[data-testid="restore-confirm-success"]')).toBeVisible()

      await expect.poll(async () => readFile(notePath, 'utf-8')).toBe('# Checkpoint content')

      await restoreDialog.getByRole('button', { name: '閉じる' }).click()
      await expect(restoreOverlay).toHaveCount(0)

      const beforeRestoreEntry = window.locator('[data-testid="history-list-entry"]', {
        hasText: '復元前の退避'
      })
      await expect(beforeRestoreEntry).toBeVisible()

      await deleteProject(window, 'TASK-062 Restore Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: 復元確認ダイアログを閉じてキャンセルすると、ファイル内容は変更されない', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-restore-cancel-'))
    const notePath = path.join(projectRootPath, 'note.md')
    await writeFile(notePath, '# Initial content', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-062 Cancel Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-history"]').click()
      await expect(window.locator('[data-testid="history-list"]')).toBeVisible()

      await createCheckpointViaUi(
        window,
        notePath,
        '# Checkpoint content',
        'キャンセルテスト用チェックポイント'
      )

      await writeFile(notePath, '# Content before cancel test', 'utf-8')

      const historyEntry = window.locator('[data-testid="history-list-entry"]', {
        hasText: 'キャンセルテスト用チェックポイント'
      })
      await expect(historyEntry).toBeVisible()
      await historyEntry.click()

      const detail = window.locator('[data-testid="checkpoint-detail"]')
      const fileEntry = detail.locator('[data-testid="checkpoint-detail-file-entry"]', {
        hasText: 'note.md'
      })
      await fileEntry.locator('[data-testid="checkpoint-detail-restore-button"]').click()

      const restoreOverlay = window.locator('[data-testid="restore-confirm-overlay"]')
      const restoreDialog = restoreOverlay.locator('[data-testid="restore-confirm-dialog"]')
      await expect(restoreDialog.locator('[data-testid="restore-confirm-diff"]')).toBeVisible()

      await restoreDialog.getByRole('button', { name: '閉じる' }).click()
      await expect(restoreOverlay).toHaveCount(0)

      const content = await readFile(notePath, 'utf-8')
      expect(content).toBe('# Content before cancel test')

      const beforeRestoreEntry = window.locator('[data-testid="history-list-entry"]', {
        hasText: '復元前の退避'
      })
      await expect(beforeRestoreEntry).toHaveCount(0)

      await deleteProject(window, 'TASK-062 Cancel Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
