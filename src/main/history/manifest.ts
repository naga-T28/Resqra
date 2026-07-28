import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { atomicWriteFile } from '../fs/atomic-write'
import { saveObject } from './object-store'

export type CheckpointType =
  | 'manual'
  | 'session_end'
  | 'task_complete'
  | 'before_ai_edit'
  | 'after_ai_edit'
  | 'before_restore'
  | 'milestone'
  | 'auto_recovery'

export type CheckpointCreatedBy = 'user' | 'agent' | 'system'

/** requirements.md 26.5節のCheckpointメタデータ。 */
export interface CheckpointMetadata {
  readonly id: string
  readonly projectId: string
  readonly parentCheckpointId: string | null
  readonly type: CheckpointType
  readonly title: string
  readonly description: string
  readonly taskId: string | null
  readonly researchSessionId: string | null
  readonly createdBy: CheckpointCreatedBy
  readonly createdAt: string
  readonly fileCount: number
  readonly addedLines: number
  readonly deletedLines: number
  readonly isMilestone: boolean
}

export type ManifestStorageMode = 'full' | 'metadata_only' | 'excluded'

export interface ManifestFileInput {
  readonly relativePath: string
  readonly content: Buffer | string
  readonly mimeType: string
  readonly storageMode: ManifestStorageMode
}

/** requirements.md 26.6節・26.8節のmanifest内ファイルエントリ。 */
export interface ManifestFileEntry {
  readonly relativePath: string
  readonly contentHash: string
  readonly fileSize: number
  readonly mimeType: string
  readonly storageMode: ManifestStorageMode
}

export interface CheckpointManifest {
  readonly formatVersion: 1
  readonly checkpoint: CheckpointMetadata
  readonly files: readonly ManifestFileEntry[]
}

export interface CommitManifestInput {
  readonly checkpoint: CheckpointMetadata
  readonly files: readonly ManifestFileInput[]
}

export interface CommitManifestResult {
  readonly manifestFilePath: string
  readonly manifestHashFilePath: string
  readonly manifestHash: string
  readonly manifest: CheckpointManifest
}

export function getManifestsDirPath(rootPath: string): string {
  return path.join(rootPath, '.researchflow', 'history', 'manifests')
}

export function getManifestFilePath(rootPath: string, checkpointId: string): string {
  return path.join(getManifestsDirPath(rootPath), `${checkpointId}.json`)
}

function toBuffer(content: Buffer | string): Buffer {
  return typeof content === 'string' ? Buffer.from(content, 'utf-8') : content
}

/**
 * requirements.md 15.8節・26.5節・26.8節、design.md 7.4節のmanifest原子的コミット。
 * 各対象ファイルの内容をTASK-032のオブジェクトストアへ保存し、その結果得られる
 * contentHashを含むmanifest本体をTASK-014の`atomicWriteFile`で原子的に書き込む。
 * manifest本体からSHA-256を計算し、隣接する`.sha256`ファイルへ保存する。
 */
export async function commitManifest(
  rootPath: string,
  input: CommitManifestInput
): Promise<CommitManifestResult> {
  const files: ManifestFileEntry[] = []
  for (const fileInput of input.files) {
    const buffer = toBuffer(fileInput.content)
    const contentHash = await saveObject(rootPath, buffer)
    files.push({
      relativePath: fileInput.relativePath,
      contentHash,
      fileSize: buffer.length,
      mimeType: fileInput.mimeType,
      storageMode: fileInput.storageMode
    })
  }

  const manifest: CheckpointManifest = {
    formatVersion: 1,
    checkpoint: input.checkpoint,
    files
  }
  const manifestJson = JSON.stringify(manifest, null, 2)
  const manifestHash = createHash('sha256').update(manifestJson, 'utf-8').digest('hex')

  const manifestFilePath = getManifestFilePath(rootPath, input.checkpoint.id)
  const manifestHashFilePath = `${manifestFilePath}.sha256`

  await mkdir(path.dirname(manifestFilePath), { recursive: true })
  await atomicWriteFile(manifestFilePath, manifestJson)
  await atomicWriteFile(manifestHashFilePath, manifestHash)

  return { manifestFilePath, manifestHashFilePath, manifestHash, manifest }
}

/** 保存済みmanifestファイルを読み込む。 */
export async function readManifest(manifestFilePath: string): Promise<CheckpointManifest> {
  const raw = await readFile(manifestFilePath, 'utf-8')
  return JSON.parse(raw) as CheckpointManifest
}
