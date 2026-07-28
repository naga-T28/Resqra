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

async function openNoteInFileTab(window: Page): Promise<void> {
  await window.locator('[data-testid="sidebar-tab-file"]').click()
  const noteEntry = window.locator('[data-testid="file-tree-entry"]', { hasText: 'note.md' })
  await expect(noteEntry).toBeVisible()
  await noteEntry.getByText('note.md').click()
  await expect(window.locator('[data-testid="workspace-editor"]')).toBeVisible()
}

test.describe('外部変更競合UI（TASK-058）', () => {
  test('未編集時: 外部プロセスがファイルを変更すると確認なしで自動的に再読込される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-external-change-'))
    const notePath = path.join(projectRootPath, 'note.md')
    await writeFile(notePath, '# Initial content', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-058 Auto Reload Project', projectRootPath)
      await openNoteInFileTab(window)
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText(
        'Initial content'
      )

      await writeFile(notePath, '# Externally updated content', 'utf-8')

      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText(
        'Externally updated content',
        { timeout: 5000 }
      )
      await expect(window.locator('[data-testid="external-change-dialog"]')).toHaveCount(0)

      await deleteProject(window, 'TASK-058 Auto Reload Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('編集中: 未保存の変更がある状態で外部変更されると競合ダイアログが表示され、選択に応じて反映/保持される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-external-change-'))
    const notePath = path.join(projectRootPath, 'note.md')
    await writeFile(notePath, '# Initial content', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-058 Conflict Project', projectRootPath)
      await openNoteInFileTab(window)

      const editableContent = window.locator('[data-testid="markdown-editor"] .cm-content')
      await editableContent.click()
      await window.keyboard.press('End')
      await window.keyboard.type(' — local edit')
      await expect(window.locator('[data-testid="markdown-editor-dirty-state"]')).toContainText(
        '未保存の変更があります'
      )

      await writeFile(notePath, '# Externally updated during edit', 'utf-8')

      const dialog = window.locator('[data-testid="external-change-dialog"]')
      await expect(dialog).toBeVisible({ timeout: 5000 })

      await dialog.getByRole('button', { name: '現在の編集内容を保持' }).click()
      await expect(dialog).toHaveCount(0)
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText('local edit')

      // 直前の入力に対する自動保存（1秒デバウンス）が確実に完了するのを待つ。自動保存自体も
      // `fs:changed`を発火させ、自己書込みを外部変更と誤検知しうる（TASK-058の既知の制約、
      // 未解決事項節参照）ため、その際に競合ダイアログが再表示された場合は保持し続ける。
      await expect(window.locator('[data-testid="markdown-editor-dirty-state"]')).toContainText(
        '保存済み',
        { timeout: 5000 }
      )
      if (await dialog.isVisible()) {
        await dialog.getByRole('button', { name: '現在の編集内容を保持' }).click()
        await expect(dialog).toHaveCount(0)
      }

      await writeFile(notePath, '# Yet another external update', 'utf-8')
      const secondDialog = window.locator('[data-testid="external-change-dialog"]')
      await expect(secondDialog).toBeVisible({ timeout: 5000 })
      await secondDialog.getByRole('button', { name: '外部の変更を反映' }).click()
      await expect(secondDialog).toHaveCount(0)
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText(
        'Yet another external update',
        { timeout: 5000 }
      )
      await expect(window.locator('[data-testid="markdown-editor"]')).not.toContainText(
        'local edit'
      )

      await deleteProject(window, 'TASK-058 Conflict Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
