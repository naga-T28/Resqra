import { createHash } from 'node:crypto'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

const HASH_PREFIX_LENGTH = 2

/** requirements.md 15.8節の履歴オブジェクトストア保存先。 */
export function getObjectsDirPath(rootPath: string): string {
  return path.join(rootPath, '.researchflow', 'history', 'objects')
}

function computeContentHash(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex')
}

/** `getObjectsDirPath`基準の相対パス（`<hash先頭2桁>/<hash>`）。TASK-040の`file_objects.storage_path`が利用する。 */
export function getObjectRelativeStoragePath(contentHash: string): string {
  return path.join(contentHash.slice(0, HASH_PREFIX_LENGTH), contentHash)
}

function getObjectFilePath(rootPath: string, contentHash: string): string {
  return path.join(getObjectsDirPath(rootPath), getObjectRelativeStoragePath(contentHash))
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath)
    return true
  } catch {
    return false
  }
}

/**
 * requirements.md 15.8節・26.7節のオブジェクトストア書込。design.md 4.2節のとおり
 * `history/objects/<hash先頭2桁>/<hash>`へzlib圧縮して保存する。同一内容は既存の
 * ハッシュと一致するため、既にファイルが存在する場合は書込みを省略する（重複排除）。
 * 大容量ファイルのストリーミング対応は行わず、全体をメモリに読み込む簡易実装とする。
 */
export async function saveObject(rootPath: string, content: Buffer | string): Promise<string> {
  const buffer = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content
  const contentHash = computeContentHash(buffer)
  const objectFilePath = getObjectFilePath(rootPath, contentHash)

  if (!(await pathExists(objectFilePath))) {
    await mkdir(path.dirname(objectFilePath), { recursive: true })
    await writeFile(objectFilePath, gzipSync(buffer))
  }

  return contentHash
}

/** 保存済みオブジェクトをハッシュ値で読み出し、展開して返す。 */
export async function loadObject(rootPath: string, contentHash: string): Promise<Buffer> {
  const compressed = await readFile(getObjectFilePath(rootPath, contentHash))
  return gunzipSync(compressed)
}

/** 指定したハッシュのオブジェクトが既に保存されているかを確認する。 */
export async function hasObject(rootPath: string, contentHash: string): Promise<boolean> {
  return pathExists(getObjectFilePath(rootPath, contentHash))
}
