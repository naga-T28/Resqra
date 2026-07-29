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

test.describe('AppShell統合：右AIパネル（TASK-067）', () => {
  test('プロジェクトを選択すると右パネルにプロジェクト情報が表示され、TASKを選択するとコンテキスト候補が表示される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-agent-panel-'))
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-067 Agent Panel Project', projectRootPath)

      const agentPanel = window.locator('[data-testid="agent-panel"]')
      await expect(agentPanel).toBeVisible()
      await expect(agentPanel.locator('[data-testid="agent-panel-project-name"]')).toHaveText(
        'TASK-067 Agent Panel Project'
      )
      await expect(agentPanel.locator('[data-testid="agent-panel-root-path"]')).toHaveText(
        projectRootPath
      )

      // TASK未選択の間はコンテキストファイル候補が0件
      await expect(agentPanel.locator('[data-testid="context-file-candidate-item"]')).toHaveCount(0)

      // チャット入力欄・差分承認コンポーネントは常に表示される
      await expect(agentPanel.locator('[data-testid="agent-chat-view"]')).toBeVisible()
      await expect(agentPanel.locator('[data-testid="agent-chat-prompt-input"]')).toBeVisible()
      await expect(agentPanel.locator('[data-testid="diff-approval-view"]')).toBeVisible()

      // TASKを作成し、右パネルのTASK選択に反映されることを確認する
      await window.locator('[data-testid="sidebar-tab-task"]').click()
      await window.getByRole('button', { name: '新規TASK作成' }).click()
      const createTaskOverlay = window.locator('[data-testid="create-task-overlay"]')
      await createTaskOverlay.locator('[data-testid="create-task-title"]').fill('右パネルテスト')
      await createTaskOverlay.locator('[data-testid="create-task-slug"]').fill('agent-panel-test')
      await createTaskOverlay.getByRole('button', { name: '作成', exact: true }).click()
      await expect(createTaskOverlay.locator('[data-testid="create-task-success"]')).toBeVisible()
      await createTaskOverlay.getByRole('button', { name: '閉じる' }).click()

      await agentPanel.locator('[data-testid="agent-panel-refresh-tasks"]').click()
      await agentPanel.locator('[data-testid="agent-panel-task-select"]').selectOption({
        label: 'TASK-001 右パネルテスト'
      })

      await expect(
        agentPanel.locator('[data-testid="context-file-candidate-item"]')
      ).not.toHaveCount(0)
      await expect(agentPanel.locator('[data-testid="context-file-candidate-list"]')).toContainText(
        'AGENTS.md'
      )

      await deleteProject(window, 'TASK-067 Agent Panel Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系: TASK選択を未選択に戻すと、コンテキストファイル候補が再び0件になる', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-agent-panel-reset-'))
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-067 Reset Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-task"]').click()
      await window.getByRole('button', { name: '新規TASK作成' }).click()
      const createTaskOverlay = window.locator('[data-testid="create-task-overlay"]')
      await createTaskOverlay.locator('[data-testid="create-task-title"]').fill('リセットテスト')
      await createTaskOverlay.locator('[data-testid="create-task-slug"]').fill('reset-test')
      await createTaskOverlay.getByRole('button', { name: '作成', exact: true }).click()
      await expect(createTaskOverlay.locator('[data-testid="create-task-success"]')).toBeVisible()
      await createTaskOverlay.getByRole('button', { name: '閉じる' }).click()

      const agentPanel = window.locator('[data-testid="agent-panel"]')
      await agentPanel.locator('[data-testid="agent-panel-refresh-tasks"]').click()
      await agentPanel.locator('[data-testid="agent-panel-task-select"]').selectOption({
        label: 'TASK-001 リセットテスト'
      })
      await expect(
        agentPanel.locator('[data-testid="context-file-candidate-item"]')
      ).not.toHaveCount(0)

      await agentPanel.locator('[data-testid="agent-panel-task-select"]').selectOption({
        label: '（未選択）'
      })
      await expect(agentPanel.locator('[data-testid="context-file-candidate-item"]')).toHaveCount(0)

      await deleteProject(window, 'TASK-067 Reset Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
