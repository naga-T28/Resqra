import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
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

test.describe('AppShell', () => {
  test('renders the left sidebar, main workspace, right AI panel and status bar', async () => {
    const { app, window, userDataDir } = await launchApp()

    try {
      await expect(window.locator('[data-testid="left-sidebar"]')).toBeVisible()
      await expect(window.locator('[data-testid="main-workspace"]')).toBeVisible()
      await expect(window.locator('[data-testid="right-agent-panel"]')).toBeVisible()
      await expect(window.locator('[data-testid="status-bar"]')).toBeVisible()
    } finally {
      await app.close()
      await rm(userDataDir, { recursive: true, force: true })
    }
  })

  test('does not expose Node.js globals to the renderer', async () => {
    const { app, window, userDataDir } = await launchApp()

    try {
      const hasRequire = await window.evaluate(() => 'require' in globalThis)
      const hasProcess = await window.evaluate(() => 'process' in globalThis)

      expect(hasRequire).toBe(false)
      expect(hasProcess).toBe(false)
    } finally {
      await app.close()
      await rm(userDataDir, { recursive: true, force: true })
    }
  })
})
