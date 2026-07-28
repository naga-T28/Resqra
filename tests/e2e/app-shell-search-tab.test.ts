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

test.describe('AppShell統合：検索タブ（TASK-057）', () => {
  test('本文キーワードで検索するとファイルが一覧表示され、クリックで開ける', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-search-tab-'))
    await writeFile(
      path.join(projectRootPath, 'note.md'),
      '# メモ\n\n特徴的な検索対象文言',
      'utf-8'
    )
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-057 Search Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-search"]').click()
      await expect(window.locator('[data-testid="search-panel"]')).toBeVisible()

      await window.getByLabel('検索キーワード').fill('特徴的な検索対象文言')
      await window.getByRole('button', { name: '検索' }).click()

      const resultItem = window.locator('[data-testid="search-result-item"]', {
        hasText: 'note.md'
      })
      await expect(resultItem).toBeVisible()
      await resultItem.click()

      const editorContainer = window.locator('[data-testid="workspace-editor"]')
      await expect(editorContainer).toBeVisible()
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText(
        '特徴的な検索対象文言'
      )

      await deleteProject(window, 'TASK-057 Search Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: 一致しないキーワードでは結果0件の表示になりエラーにならない', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-search-tab-'))
    await writeFile(path.join(projectRootPath, 'note.md'), '# メモ\n\n本文', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-057 Empty Result Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-search"]').click()
      await window.getByLabel('検索キーワード').fill('一致しないはずのキーワードxyz')
      await window.getByRole('button', { name: '検索' }).click()

      await expect(window.locator('[data-testid="search-empty-result"]')).toBeVisible()
      await expect(window.locator('[data-testid="search-result-item"]')).toHaveCount(0)

      await deleteProject(window, 'TASK-057 Empty Result Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
