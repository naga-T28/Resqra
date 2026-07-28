import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { hasObject } from './object-store'
import type { CheckpointManifest } from './manifest'

export type ManifestIntegrityStatus = 'valid' | 'missing_objects' | 'hash_mismatch'

export interface ManifestIntegrityResult {
  readonly checkpointId: string
  readonly manifestFilePath: string
  readonly status: ManifestIntegrityStatus
  readonly missingContentHashes: readonly string[]
  /** `status`が`hash_mismatch`の場合は内容を信用できないため`null`。 */
  readonly manifest: CheckpointManifest | null
}

/**
 * design.md 4.3節・requirements.md 15.8節のmanifest整合性検証。隣接する`.sha256`との
 * 一致を確認したうえで、参照する各オブジェクトがTASK-032のオブジェクトストアに実在するかを
 * 確認する。manifest本体・`.sha256`ファイルの読込自体に失敗した場合（欠損・破損）も
 * 内容を信用できない点でハッシュ不一致と同様に扱い、`hash_mismatch`として返す。
 */
export async function verifyManifestIntegrity(
  rootPath: string,
  manifestFilePath: string
): Promise<ManifestIntegrityResult> {
  const checkpointId = path.basename(manifestFilePath, '.json')

  let manifestJson: string
  let expectedHash: string
  try {
    manifestJson = await readFile(manifestFilePath, 'utf-8')
    expectedHash = (await readFile(`${manifestFilePath}.sha256`, 'utf-8')).trim()
  } catch {
    return {
      checkpointId,
      manifestFilePath,
      status: 'hash_mismatch',
      missingContentHashes: [],
      manifest: null
    }
  }

  const actualHash = createHash('sha256').update(manifestJson, 'utf-8').digest('hex')
  if (actualHash !== expectedHash) {
    return {
      checkpointId,
      manifestFilePath,
      status: 'hash_mismatch',
      missingContentHashes: [],
      manifest: null
    }
  }

  const manifest = JSON.parse(manifestJson) as CheckpointManifest
  const missingContentHashes: string[] = []
  for (const file of manifest.files) {
    if (!(await hasObject(rootPath, file.contentHash))) {
      missingContentHashes.push(file.contentHash)
    }
  }

  return {
    checkpointId,
    manifestFilePath,
    status: missingContentHashes.length > 0 ? 'missing_objects' : 'valid',
    missingContentHashes,
    manifest
  }
}
