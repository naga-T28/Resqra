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
import type { ResqraApi } from '../../src/preload'

// tsconfig.node.json（このテストファイルが属するプロジェクト）はDOM libを含まないため、
// `window`のグローバル型は存在しない。ブラウザ側で実行されるevaluateコールバック内では、
// 関数の外にある識別子を参照できない（Playwrightがコールバック本体のみをシリアライズして
// ブラウザへ送るため）ので、コールバック内で毎回`globalThis`をこの形でキャストする。
type ResqraGlobal = { resqra: ResqraApi }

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

test.describe('AppShell統合：ダッシュボードUI（TASK-054）', () => {
  test('現在のフェーズ・TASK内訳・最近の意思決定・最終研究日時が表示される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-dashboard-tab-'))
    await writeFile(
      path.join(projectRootPath, 'PROGRESS.md'),
      '## 現在のフェーズ\n\nE2Eテスト用のフェーズ説明。\n',
      'utf-8'
    )
    await writeFile(
      path.join(projectRootPath, 'DECISIONS.md'),
      '## 2026-07-28: E2Eテスト用の決定事項\n\n- 内容\n',
      'utf-8'
    )
    const tasksDirPath = path.join(projectRootPath, 'tasks')
    await mkdir(tasksDirPath, { recursive: true })
    await writeFile(
      path.join(tasksDirPath, 'TASK-001-done.md'),
      '---\nid: TASK-001\ntitle: 完了タスク\nstatus: done\n---\n',
      'utf-8'
    )
    await writeFile(
      path.join(tasksDirPath, 'TASK-002-in-progress.md'),
      '---\nid: TASK-002\ntitle: 作業中タスク\nstatus: in_progress\n---\n',
      'utf-8'
    )
    await writeFile(
      path.join(tasksDirPath, 'TASK-003-backlog.md'),
      '---\nid: TASK-003\ntitle: 未着手タスク\nstatus: backlog\n---\n',
      'utf-8'
    )
    await writeFile(path.join(projectRootPath, 'note.md'), '本文', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      const projectId = await registerAndSwitchToProject(
        window,
        'TASK-054 Dashboard Project',
        projectRootPath
      )

      const createResult = await window.evaluate(
        async ({ rootPath, projectId }) => {
          const resqra = (globalThis as unknown as ResqraGlobal).resqra
          return resqra.checkpoint.create({
            rootPath,
            projectId,
            title: 'E2Eダッシュボード用チェックポイント',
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

      await window.locator('[data-testid="sidebar-tab-dashboard"]').click()
      await expect(window.locator('[data-testid="dashboard-view"]')).toBeVisible()

      await expect(window.locator('[data-testid="dashboard-current-phase"]')).toContainText(
        'E2Eテスト用のフェーズ説明。'
      )
      await expect(window.locator('[data-testid="dashboard-task-count-done"]')).toContainText('1')
      await expect(
        window.locator('[data-testid="dashboard-task-count-in-progress"]')
      ).toContainText('1')
      await expect(window.locator('[data-testid="dashboard-task-count-backlog"]')).toContainText(
        '1'
      )
      await expect(window.locator('[data-testid="dashboard-recent-decisions"]')).toContainText(
        'E2Eテスト用の決定事項'
      )
      await expect(window.locator('[data-testid="dashboard-last-research-at"]')).not.toContainText(
        '未記録'
      )

      await deleteProject(window, 'TASK-054 Dashboard Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('異常系(境界値): チェックポイントが1件も存在しないプロジェクトでは最終研究日時が未記録表示になりエラーにならない', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-dashboard-tab-'))
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-054 Empty Dashboard Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-dashboard"]').click()
      await expect(window.locator('[data-testid="dashboard-view"]')).toBeVisible()

      await expect(window.locator('[data-testid="dashboard-last-research-at"]')).toContainText(
        '未記録'
      )
      await expect(window.locator('[data-testid="dashboard-current-phase"]')).toContainText(
        '未記録'
      )
      await expect(window.locator('[data-testid="dashboard-task-count-done"]')).toContainText('0')
      await expect(window.locator('[role="alert"]')).toHaveCount(0)

      await deleteProject(window, 'TASK-054 Empty Dashboard Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
