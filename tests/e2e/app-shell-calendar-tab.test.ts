import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

test.describe('AppShell統合：カレンダータブ + 日次記録ビュー（TASK-051）', () => {
  test('存在しない日付を選択するとテンプレート付きノートが新規作成され、エディタで開かれる', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-calendar-tab-'))
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-051 New Date Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-calendar"]').click()
      await expect(window.locator('[data-testid="daily-record-view"]')).toBeVisible()

      await window.getByLabel('日付').fill('2026-07-27')
      await window.getByRole('button', { name: '開く' }).click()

      const editorContainer = window.locator('[data-testid="workspace-editor"]')
      await expect(editorContainer).toBeVisible()
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText(
        '今日行ったこと'
      )

      const createdContent = await readFile(
        path.join(projectRootPath, 'outputs/reports/daily/2026-07-27.md'),
        'utf-8'
      )
      expect(createdContent).toContain('## 今日行ったこと')
      expect(createdContent).toContain('## 関連チェックポイント')

      await deleteProject(window, 'TASK-051 New Date Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('既存の日次記録がある日付を選択すると、その内容がエディタに表示される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-calendar-tab-'))
    const dailyDir = path.join(projectRootPath, 'outputs/reports/daily')
    await mkdir(dailyDir, { recursive: true })
    await writeFile(
      path.join(dailyDir, '2026-07-24.md'),
      '# 日次記録 2026-07-24\n\n## 今日行ったこと\n\n既存の記録内容',
      'utf-8'
    )
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-051 Existing Date Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-calendar"]').click()
      await window.getByLabel('日付').fill('2026-07-24')
      await window.getByRole('button', { name: '開く' }).click()

      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText(
        '既存の記録内容'
      )

      await deleteProject(window, 'TASK-051 Existing Date Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})

function todayDateString(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

test.describe('AppShell統合：月間カレンダーUI + 活動情報算出（TASK-052, TASK-055）', () => {
  test('今日作成したチェックポイントの件数・変更ファイルがカレンダーに反映され、日付セルクリックで日次記録が開く', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-monthly-calendar-'))
    await writeFile(path.join(projectRootPath, 'note.md'), 'Hello checkpoint', 'utf-8')
    const { app, window, userDataDir } = await launchApp()

    try {
      const projectId = await registerAndSwitchToProject(
        window,
        'TASK-052 Monthly Calendar Project',
        projectRootPath
      )

      const createResult = await window.evaluate(
        async ({ rootPath, projectId }) => {
          const resqra = (globalThis as unknown as ResqraGlobal).resqra
          return resqra.checkpoint.create({
            rootPath,
            projectId,
            title: 'E2E月間カレンダー用チェックポイント',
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

      await window.locator('[data-testid="sidebar-tab-calendar"]').click()
      await expect(window.locator('[data-testid="monthly-calendar-view"]')).toBeVisible()

      const todayCell = window.locator(
        `[data-testid="monthly-calendar-cell"][data-date="${todayDateString()}"]`
      )
      await expect(todayCell).toContainText('CP1')

      await todayCell.click()

      const editorContainer = window.locator('[data-testid="workspace-editor"]')
      await expect(editorContainer).toBeVisible()
      await expect(window.locator('[data-testid="markdown-editor"]')).toContainText(
        '今日行ったこと'
      )

      const detail = window.locator('[data-testid="monthly-calendar-detail"]')
      await expect(detail).toBeVisible()
      await expect(detail.locator('[data-testid="monthly-calendar-changed-files"]')).toContainText(
        'note.md'
      )

      await deleteProject(window, 'TASK-052 Monthly Calendar Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('前月・翌月ボタンで表示月が切り替わり、活動のない日付セルは「活動なし」と表示される', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-monthly-calendar-'))
    const { app, window, userDataDir } = await launchApp()

    try {
      await registerAndSwitchToProject(window, 'TASK-052 Month Nav Project', projectRootPath)

      await window.locator('[data-testid="sidebar-tab-calendar"]').click()
      await expect(window.locator('[data-testid="monthly-calendar-view"]')).toBeVisible()

      const label = window.locator('[data-testid="monthly-calendar-label"]')
      const initialLabel = await label.textContent()

      await window.getByRole('button', { name: '前月' }).click()
      await expect(label).not.toHaveText(initialLabel ?? '')

      await window.getByRole('button', { name: '翌月' }).click()
      await expect(label).toHaveText(initialLabel ?? '')

      const firstCell = window.locator('[data-testid="monthly-calendar-cell"]').first()
      await firstCell.click()
      await expect(window.locator('[data-testid="monthly-calendar-detail-empty"]')).toContainText(
        '活動なし'
      )

      await deleteProject(window, 'TASK-052 Month Nav Project')
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
