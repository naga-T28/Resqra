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

test.describe('AppShell統合：複数タブ + 分割編集/プレビュー（TASK-049）', () => {
  test('複数ファイルを開いてタブ切り替え・分割表示ができる', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-tabs-split-'))
    await writeFile(path.join(projectRootPath, 'first.md'), '# First\n\nOne', 'utf-8')
    await writeFile(path.join(projectRootPath, 'second.md'), '# Second\n\nTwo', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-049 Tabs Split Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-file"]').click()
      await expect(window.locator('[data-testid="file-panel"]')).toBeVisible()

      const firstEntry = window.locator('[data-testid="file-tree-entry"]', { hasText: 'first.md' })
      await firstEntry.getByText('first.md').click()

      const secondEntry = window.locator('[data-testid="file-tree-entry"]', {
        hasText: 'second.md'
      })
      await secondEntry.getByText('second.md').click()

      const tabs = window.locator('[data-testid="workspace-tab"]')
      await expect(tabs).toHaveCount(2)

      // 直近に開いたファイル（second.md）のタブがアクティブになっていること
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText('Second')

      // 1つ目のタブに切り替えられること
      await tabs.filter({ hasText: 'first.md' }).getByRole('tab').click()
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText('First')

      // 分割表示に切り替えると編集・プレビューが同時に表示されること
      await window.getByRole('button', { name: '分割表示' }).click()
      await expect(window.locator('[data-testid="workspace-editor"]')).toBeVisible()
      await expect(window.locator('[data-testid="workspace-preview"]')).toBeVisible()
      await expect(window.locator('[data-testid="workspace-preview"]')).toContainText('First')

      await deleteProject(window, 'TASK-049 Tabs Split Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: タブを閉じると一覧から消え、最後のタブを閉じるとメインワークスペース表示に戻る', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-tabs-split-'))
    await writeFile(path.join(projectRootPath, 'only.md'), '# Only', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-049 Close Tab Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-file"]').click()
      const onlyEntry = window.locator('[data-testid="file-tree-entry"]', { hasText: 'only.md' })
      await onlyEntry.getByText('only.md').click()

      await expect(window.locator('[data-testid="workspace-tab"]')).toHaveCount(1)

      await window.getByRole('button', { name: 'only.mdを閉じる' }).click()

      await expect(window.locator('[data-testid="workspace-tabs"]')).toHaveCount(0)
      await expect(window.locator('[data-testid="main-workspace"]')).toContainText('Main Workspace')

      await deleteProject(window, 'TASK-049 Close Tab Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
