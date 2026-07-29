import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createConfigStore, EMPTY_PROJECT_CONFIG } from '../../../src/main/project/config-store'
import {
  createProtectedPathRules,
  createExcludedPathRules
} from '../../../src/main/security/path-rules'

describe('プロジェクト設定UI（保護パス編集）の統合テスト', () => {
  let workDir: string
  let projectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-settings-update-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 保護パスを1件追加して保存すると、config.jsonに反映され判定エンジンにも反映される', async () => {
    const configStore = createConfigStore(projectRootPath)
    await configStore.writeConfig({ ...EMPTY_PROJECT_CONFIG, protectedPaths: ['data/raw/**'] })

    const current = await configStore.readConfig()
    const updatedPatterns = [...current.protectedPaths, 'literature/private/**']
    const writeResult = await configStore.writeConfig({
      ...current,
      protectedPaths: updatedPatterns
    })

    expect(writeResult).toEqual({ ok: true })

    const saved = await configStore.readConfig()
    expect(saved.protectedPaths).toEqual(['data/raw/**', 'literature/private/**'])

    const rules = createProtectedPathRules(saved.protectedPaths)
    expect(rules.isAiReadDenied('literature/private/interview.txt')).toBe(true)
  })

  it('正常系: 保護パスを削除して保存すると、以後そのパスは判定対象から外れる', async () => {
    const configStore = createConfigStore(projectRootPath)
    await configStore.writeConfig({
      ...EMPTY_PROJECT_CONFIG,
      protectedPaths: ['data/raw/**', 'secrets/**']
    })

    const current = await configStore.readConfig()
    const remaining = current.protectedPaths.filter((pattern) => pattern !== 'secrets/**')
    const writeResult = await configStore.writeConfig({ ...current, protectedPaths: remaining })

    expect(writeResult).toEqual({ ok: true })

    const saved = await configStore.readConfig()
    const rules = createProtectedPathRules(saved.protectedPaths)
    expect(rules.isAiReadDenied('secrets/token.txt')).toBe(false)
    expect(rules.isAiReadDenied('data/raw/participant-01.csv')).toBe(true)
  })

  it('異常系: 秘密値らしき文字列を保護パスパターンとして追加しようとすると保存が拒否され、既存の設定は変化しない', async () => {
    const configStore = createConfigStore(projectRootPath)
    await configStore.writeConfig({ ...EMPTY_PROJECT_CONFIG, protectedPaths: ['data/raw/**'] })

    const current = await configStore.readConfig()
    const writeResult = await configStore.writeConfig({
      ...current,
      protectedPaths: [...current.protectedPaths, 'sk-' + 'a'.repeat(40)]
    })

    expect(writeResult).toEqual({ ok: false, reason: 'SECRET_VALUE_DETECTED' })

    const saved = await configStore.readConfig()
    expect(saved.protectedPaths).toEqual(['data/raw/**'])
  })

  it('正常系: 除外パスを1件追加して保存すると、config.jsonに反映され判定エンジンにも反映される（TASK-070）', async () => {
    const configStore = createConfigStore(projectRootPath)
    await configStore.writeConfig({ ...EMPTY_PROJECT_CONFIG, excludedPaths: [] })

    const current = await configStore.readConfig()
    const updatedPatterns = [...current.excludedPaths, 'archive/**']
    const writeResult = await configStore.writeConfig({
      ...current,
      excludedPaths: updatedPatterns
    })

    expect(writeResult).toEqual({ ok: true })

    const saved = await configStore.readConfig()
    expect(saved.excludedPaths).toEqual(['archive/**'])

    const rules = createExcludedPathRules(saved.excludedPaths)
    expect(rules.isSearchExcluded('archive/old-note.md')).toBe(true)
  })

  it('異常系: 除外パス削除後は該当パスが検索除外判定の対象から外れる（TASK-070）', async () => {
    const configStore = createConfigStore(projectRootPath)
    await configStore.writeConfig({
      ...EMPTY_PROJECT_CONFIG,
      excludedPaths: ['archive/**', 'drafts/**']
    })

    const current = await configStore.readConfig()
    const remaining = current.excludedPaths.filter((pattern) => pattern !== 'drafts/**')
    const writeResult = await configStore.writeConfig({ ...current, excludedPaths: remaining })

    expect(writeResult).toEqual({ ok: true })

    const saved = await configStore.readConfig()
    const rules = createExcludedPathRules(saved.excludedPaths)
    expect(rules.isSearchExcluded('drafts/memo.md')).toBe(false)
    expect(rules.isSearchExcluded('archive/old-note.md')).toBe(true)
  })
})
