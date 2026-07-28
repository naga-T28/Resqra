import { promises as fsPromises } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createConfigStore,
  EMPTY_PROJECT_CONFIG,
  EMPTY_PROJECT_LOCAL_CONFIG,
  looksLikeSecretValue
} from '../../../src/main/project/config-store'

describe('looksLikeSecretValue', () => {
  it('正常系: 短い通常の文字列は秘密値と判定しない', () => {
    expect(looksLikeSecretValue('My Research Project')).toBe(false)
  })

  it('正常系: UUID形式のcredentialRefは秘密値と判定しない', () => {
    expect(looksLikeSecretValue('3fa85f64-5717-4562-b3fc-2c963f66afa6')).toBe(false)
  })

  it('異常系: 既知の秘密値プレフィックス（sk-等）を持つ文字列は秘密値と判定する', () => {
    expect(looksLikeSecretValue('sk-abcdefghijklmnop')).toBe(true)
  })

  it('異常系: 32文字以上の連続した英数字は秘密値と判定する', () => {
    expect(looksLikeSecretValue('a'.repeat(40))).toBe(true)
  })
})

describe('createConfigStore', () => {
  let workDir: string

  beforeEach(async () => {
    workDir = await fsPromises.mkdtemp(path.join(tmpdir(), 'resqra-config-store-test-'))
  })

  afterEach(async () => {
    await fsPromises.rm(workDir, { recursive: true, force: true })
  })

  it('正常系: .researchflow/が存在しない場合、readConfigは既定値（空設定）を返す', async () => {
    const store = createConfigStore(workDir)
    expect(await store.readConfig()).toEqual(EMPTY_PROJECT_CONFIG)
  })

  it('正常系: .researchflow/が存在しない場合、readLocalConfigは既定値（空設定）を返す', async () => {
    const store = createConfigStore(workDir)
    expect(await store.readLocalConfig()).toEqual(EMPTY_PROJECT_LOCAL_CONFIG)
  })

  it('正常系: config.jsonへ書き込むと再読み込みで同じ内容が取得できる', async () => {
    const store = createConfigStore(workDir)
    const config = {
      name: 'My Project',
      description: 'desc',
      color: '#336699',
      defaultAgent: 'claude-code-cli',
      useBuiltInHistory: true,
      protectedPaths: ['data/raw/**'],
      excludedPaths: ['archive/**'],
      primaryManagementFilePaths: ['PROGRESS.md']
    }

    const result = await store.writeConfig(config)

    expect(result).toEqual({ ok: true })
    expect(await store.readConfig()).toEqual(config)
  })

  it('正常系: local.jsonへcredentialRefを書き込み、再読み込みすると同じ値が取得できる', async () => {
    const store = createConfigStore(workDir)
    const localConfig = { credentialRef: '3fa85f64-5717-4562-b3fc-2c963f66afa6' }

    const result = await store.writeLocalConfig(localConfig)

    expect(result).toEqual({ ok: true })
    expect(await store.readLocalConfig()).toEqual(localConfig)
  })

  it('異常系: config.jsonへ秘密値らしき文字列を書き込もうとすると拒否される', async () => {
    const store = createConfigStore(workDir)

    const result = await store.writeConfig({
      ...EMPTY_PROJECT_CONFIG,
      description: 'sk-' + 'a'.repeat(40)
    })

    expect(result).toEqual({ ok: false, reason: 'SECRET_VALUE_DETECTED' })
    expect(await store.readConfig()).toEqual(EMPTY_PROJECT_CONFIG)
  })

  it('異常系: local.jsonへ秘密値らしき文字列を書き込もうとすると拒否される', async () => {
    const store = createConfigStore(workDir)

    const result = await store.writeLocalConfig({ credentialRef: 'a'.repeat(40) })

    expect(result).toEqual({ ok: false, reason: 'SECRET_VALUE_DETECTED' })
    expect(await store.readLocalConfig()).toEqual(EMPTY_PROJECT_LOCAL_CONFIG)
  })
})
