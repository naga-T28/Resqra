import { randomUUID } from 'node:crypto'
import { safeStorage } from 'electron'

export const CREDENTIAL_SERVICE_NAME = 'Resqra' as const

/**
 * OS資格情報ストア（Electron safeStorage等）への依存を抽象化する。
 * safeStorageは実際のElectron Mainプロセス上でのみ動作するため、
 * このインターフェースを介して注入することでcredential-store.ts自体は
 * Electronランタイムなしでテストできる（path-rules.tsと同様の設計）。
 */
export interface SecureStorageBackend {
  isAvailable(): boolean
  encrypt(plainText: string): Buffer
  decrypt(cipherText: Buffer): string
}

export type CredentialRef = string

export interface CredentialStore {
  /** 秘密値を保存し、秘密値自体ではなくcredentialRefのみを返す。 */
  save(secretValue: string): CredentialRef
  /** credentialRefから秘密値を再取得する。存在しない場合はundefined。 */
  get(credentialRef: CredentialRef): string | undefined
  /** credentialRefに対応する秘密値を削除する。存在しなくても失敗しない。 */
  delete(credentialRef: CredentialRef): void
  /** 資格情報ストアが利用可能か（falseの場合はメモリ内保持のみのフォールバック）。 */
  isBackedBySecureStorage(): boolean
}

interface StoredEntry {
  readonly service: typeof CREDENTIAL_SERVICE_NAME
  // 資格情報ストア利用時のみ設定。暗号化済みのため、平文はプロセスメモリ上にも保持しない。
  readonly cipherText: Buffer | null
  // 資格情報ストア利用不可時のみ設定。当該セッションのメモリ内にのみ保持し、
  // ファイルへは一切書き出さない（design.md 9.3節）。
  readonly plainTextSessionOnly: string | null
}

/**
 * 秘密値をcredentialRef経由でのみやり取りする資格情報ストアを作る
 * （design.md 9.3節、requirements.md 6.5節・18.3節）。
 * `service = Resqra`, `account = <credentialRef>`の名前空間分離はStoredEntry.serviceで表現する。
 */
export function createCredentialStore(backend: SecureStorageBackend): CredentialStore {
  const entries = new Map<CredentialRef, StoredEntry>()
  const secureStorageAvailable = backend.isAvailable()

  return {
    save(secretValue: string): CredentialRef {
      const credentialRef = randomUUID()
      entries.set(
        credentialRef,
        secureStorageAvailable
          ? {
              service: CREDENTIAL_SERVICE_NAME,
              cipherText: backend.encrypt(secretValue),
              plainTextSessionOnly: null
            }
          : {
              service: CREDENTIAL_SERVICE_NAME,
              cipherText: null,
              plainTextSessionOnly: secretValue
            }
      )
      return credentialRef
    },

    get(credentialRef: CredentialRef): string | undefined {
      const entry = entries.get(credentialRef)
      if (!entry) {
        return undefined
      }
      if (entry.cipherText) {
        return backend.decrypt(entry.cipherText)
      }
      return entry.plainTextSessionOnly ?? undefined
    },

    delete(credentialRef: CredentialRef): void {
      entries.delete(credentialRef)
    },

    isBackedBySecureStorage(): boolean {
      return secureStorageAvailable
    }
  }
}

/**
 * Electronの`safeStorage`（OS資格情報ストア相当）を用いた本番用バックエンド。
 * Mainプロセスのランタイム上でのみ呼び出すこと（vitest等のNode単体実行では未使用）。
 */
export function createElectronSafeStorageBackend(): SecureStorageBackend {
  return {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plainText: string) => safeStorage.encryptString(plainText),
    decrypt: (cipherText: Buffer) => safeStorage.decryptString(cipherText)
  }
}
