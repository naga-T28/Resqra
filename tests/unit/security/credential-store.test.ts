import { promises as fsPromises } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  createCredentialStore,
  CREDENTIAL_SERVICE_NAME,
  type SecureStorageBackend
} from '../../../src/main/security/credential-store'

function createFakeSecureBackend(): SecureStorageBackend {
  return {
    isAvailable: () => true,
    encrypt: (plainText: string) => Buffer.from(`enc:${plainText}`, 'utf-8'),
    decrypt: (cipherText: Buffer) => cipherText.toString('utf-8').replace(/^enc:/, '')
  }
}

function createUnavailableBackend(): SecureStorageBackend {
  return {
    isAvailable: () => false,
    encrypt: () => {
      throw new Error('encrypt should not be called when backend is unavailable')
    },
    decrypt: () => {
      throw new Error('decrypt should not be called when backend is unavailable')
    }
  }
}

describe('createCredentialStore（資格情報ストア利用可能時）', () => {
  it('正常系: 秘密値を保存するとcredentialRefのみが返り、秘密値自体は返らない', () => {
    const store = createCredentialStore(createFakeSecureBackend())

    const credentialRef = store.save('sk-super-secret-value')

    expect(typeof credentialRef).toBe('string')
    expect(credentialRef.length).toBeGreaterThan(0)
    expect(credentialRef).not.toContain('sk-super-secret-value')
  })

  it('正常系: credentialRefから秘密値を再取得できる', () => {
    const store = createCredentialStore(createFakeSecureBackend())

    const credentialRef = store.save('sk-super-secret-value')

    expect(store.get(credentialRef)).toBe('sk-super-secret-value')
  })

  it('正常系: 発行されるcredentialRefは呼び出しごとに異なる（不透明・ランダム）', () => {
    const store = createCredentialStore(createFakeSecureBackend())

    const first = store.save('secret-a')
    const second = store.save('secret-a')

    expect(first).not.toBe(second)
  })

  it('正常系: 名前空間はCREDENTIAL_SERVICE_NAME（Resqra）で分離される', () => {
    expect(CREDENTIAL_SERVICE_NAME).toBe('Resqra')
  })

  it('正常系: isBackedBySecureStorageはtrueを返す', () => {
    const store = createCredentialStore(createFakeSecureBackend())
    expect(store.isBackedBySecureStorage()).toBe(true)
  })

  it('異常系: 削除後は同じcredentialRefで取得できない', () => {
    const store = createCredentialStore(createFakeSecureBackend())
    const credentialRef = store.save('sk-super-secret-value')

    store.delete(credentialRef)

    expect(store.get(credentialRef)).toBeUndefined()
  })

  it('異常系: 存在しないcredentialRefを取得するとundefinedを返す', () => {
    const store = createCredentialStore(createFakeSecureBackend())
    expect(store.get('does-not-exist')).toBeUndefined()
  })

  it('異常系: 存在しないcredentialRefを削除してもエラーにならない', () => {
    const store = createCredentialStore(createFakeSecureBackend())
    expect(() => store.delete('does-not-exist')).not.toThrow()
  })
})

describe('createCredentialStore（資格情報ストア利用不可時のフォールバック）', () => {
  it('正常系: 資格情報ストアが利用できない環境でも保存・取得はセッション内メモリで機能する', () => {
    const store = createCredentialStore(createUnavailableBackend())

    const credentialRef = store.save('sk-fallback-secret')

    expect(store.get(credentialRef)).toBe('sk-fallback-secret')
    expect(store.isBackedBySecureStorage()).toBe(false)
  })

  it('異常系: 資格情報ストア利用不可環境では、秘密値が平文ファイルへ保存されない', async () => {
    const writeFileSpy = vi.spyOn(fsPromises, 'writeFile')

    const store = createCredentialStore(createUnavailableBackend())
    store.save('sk-fallback-secret')

    expect(writeFileSpy).not.toHaveBeenCalled()

    writeFileSpy.mockRestore()
  })
})
