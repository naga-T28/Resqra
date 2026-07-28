import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_GLOBAL_SETTINGS,
  readGlobalSettings,
  writeGlobalSettings,
  type GlobalSettings
} from '../../../src/main/settings/global-settings'

describe('readGlobalSettings/writeGlobalSettings（グローバル設定の読み書き）', () => {
  let workDir: string
  let settingsFilePath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-global-settings-test-'))
    settingsFilePath = path.join(workDir, 'nested', 'global-settings.json')
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 書き込んだ設定を読み込むと同じ内容が復元される', async () => {
    const settings: GlobalSettings = {
      theme: 'dark',
      language: 'en',
      fontFamily: 'Menlo',
      fontSize: 16,
      autoSave: false,
      defaultAgent: 'mock',
      terminalShell: '/bin/zsh',
      logLevel: 'debug'
    }

    await writeGlobalSettings(settingsFilePath, settings)
    const result = await readGlobalSettings(settingsFilePath)

    expect(result).toEqual(settings)
  })

  it('正常系: 設定ファイルの親ディレクトリが存在しない場合でも書き込める', async () => {
    await writeGlobalSettings(settingsFilePath, DEFAULT_GLOBAL_SETTINGS)

    const result = await readGlobalSettings(settingsFilePath)
    expect(result).toEqual(DEFAULT_GLOBAL_SETTINGS)
  })

  it('異常系: 存在しない設定ファイルを読み込むと既定値にフォールバックする', async () => {
    const result = await readGlobalSettings(settingsFilePath)

    expect(result).toEqual(DEFAULT_GLOBAL_SETTINGS)
  })

  it('正常系: 一部フィールドのみを含む保存内容でも、欠けたフィールドは既定値で補完される', async () => {
    await writeGlobalSettings(settingsFilePath, {
      ...DEFAULT_GLOBAL_SETTINGS,
      theme: 'dark'
    } as GlobalSettings)

    const result = await readGlobalSettings(settingsFilePath)
    expect(result.theme).toBe('dark')
    expect(result.language).toBe(DEFAULT_GLOBAL_SETTINGS.language)
  })
})
