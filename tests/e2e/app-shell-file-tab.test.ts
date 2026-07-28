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

/**
 * プロジェクト一覧はアプリ全体で共有されるため（`app-db.json`）、テストが登録した
 * プロジェクトは終了時に削除し、他のテスト実行に影響を残さないようにする。
 */
async function deleteProject(window: Page, projectName: string): Promise<void> {
  await window.locator('[data-testid="sidebar-tab-project"]').click()
  const listItem = window.locator('[data-testid="project-list-item"]', { hasText: projectName })
  await listItem.getByRole('button', { name: '削除' }).click()
  await expect(listItem).toHaveCount(0)
}

test.describe('AppShell統合：サイドバータブ + ファイル閲覧・編集（TASK-041）', () => {
  test('「ファイル」タブからMarkdownファイルを開いて編集・保存・プレビュー確認ができる', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-file-tab-'))
    await writeFile(path.join(projectRootPath, 'note.md'), '# Hello\n\nWorld', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-041 File Tab Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-file"]').click()
      await expect(window.locator('[data-testid="file-panel"]')).toBeVisible()

      const noteEntry = window.locator('[data-testid="file-tree-entry"]', { hasText: 'note.md' })
      await expect(noteEntry).toBeVisible()
      await noteEntry.getByText('note.md').click()

      const editorContainer = window.locator('[data-testid="workspace-editor"]')
      await expect(editorContainer).toBeVisible()
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText('Hello')

      const editableContent = window.locator('[data-testid="markdown-editor"] .cm-content')
      await editableContent.click()
      await window.keyboard.press('End')
      await window.keyboard.type('\n\nAppended by e2e test')

      await expect
        .poll(async () => readFile(path.join(projectRootPath, 'note.md'), 'utf-8'), {
          timeout: 5000
        })
        .toContain('Appended by e2e test')

      await window.getByRole('button', { name: 'プレビュー' }).click()
      const previewContainer = window.locator('[data-testid="workspace-preview"]')
      await expect(previewContainer).toBeVisible()
      await expect(editorContainer).toBeHidden()
      await expect(previewContainer).toContainText('Appended by e2e test')

      await deleteProject(window, 'TASK-041 File Tab Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: 非Markdownファイルをクリックしてもエディタは開かない', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-file-tab-'))
    await writeFile(path.join(projectRootPath, 'data.json'), '{"value":1}', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-041 Non Markdown Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-file"]').click()
      const dataEntry = window.locator('[data-testid="file-tree-entry"]', { hasText: 'data.json' })
      await expect(dataEntry).toBeVisible()
      await dataEntry.getByText('data.json').click()

      await expect(window.locator('[data-testid="workspace-tabs"]')).toHaveCount(0)
      await expect(window.locator('[data-testid="main-workspace"]')).toContainText('Main Workspace')

      await deleteProject(window, 'TASK-041 Non Markdown Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
