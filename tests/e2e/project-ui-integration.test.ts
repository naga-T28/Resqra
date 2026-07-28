import { mkdtemp, rm } from 'node:fs/promises'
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

test.describe('プロジェクトUI統合（登録・一覧・切替・削除）', () => {
  test('フォームからプロジェクトを登録すると一覧に表示され、クリックで切替、削除で一覧から消える', async () => {
    const projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-e2e-project-'))
    const { app, window, userDataDir } = await launchApp()

    try {
      await window.getByLabel('プロジェクト名').fill('E2E Test Project')
      await window.getByLabel('ルートフォルダ').fill(projectRootPath)
      await window.getByRole('button', { name: '登録' }).click()

      const listItem = window.locator('[data-testid="project-list-item"]', {
        hasText: 'E2E Test Project'
      })
      await expect(listItem).toBeVisible()

      await listItem.click()
      await expect(listItem).toHaveAttribute('aria-current', 'true')

      await listItem.getByRole('button', { name: '削除' }).click()
      await expect(listItem).toHaveCount(0)
    } finally {
      await app.close()
      await rm(projectRootPath, { recursive: true, force: true })
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
