import { promises as fsPromises } from 'node:fs'
import { resolveRealPathWithinRoot } from '../security/path-guard'
import { atomicWriteFile } from './atomic-write'
import { isRestoreLocked } from '../history/restore-lock'

export interface ReadFileContentSuccess {
  readonly ok: true
  readonly content: string
}

export interface ReadFileContentFailure {
  readonly ok: false
  readonly reason: 'OUTSIDE_ROOT' | 'NOT_FOUND' | 'NOT_A_FILE'
}

export type ReadFileContentResult = ReadFileContentSuccess | ReadFileContentFailure

export interface WriteFileContentSuccess {
  readonly ok: true
}

export interface WriteFileContentFailure {
  readonly ok: false
  readonly reason: 'OUTSIDE_ROOT' | 'PARENT_NOT_FOUND' | 'RESTORE_LOCKED'
}

export type WriteFileContentResult = WriteFileContentSuccess | WriteFileContentFailure

/** requirements.md 8.2節のMarkdown編集で使う、ファイル内容の読み込み。 */
export async function readFileContent(
  rootPath: string,
  relativePath: string
): Promise<ReadFileContentResult> {
  const resolved = await resolveRealPathWithinRoot(rootPath, relativePath)
  if (!resolved.ok) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }

  let stats
  try {
    stats = await fsPromises.stat(resolved.absolutePath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: false, reason: 'NOT_FOUND' }
    }
    throw error
  }
  if (!stats.isFile()) {
    return { ok: false, reason: 'NOT_A_FILE' }
  }

  const content = await fsPromises.readFile(resolved.absolutePath, 'utf-8')
  return { ok: true, content }
}

/**
 * requirements.md 8.2節のMarkdown編集で使う、ファイル内容の保存。
 * TASK-014の`atomicWriteFile`（一時ファイル+rename）をそのまま利用する。
 * requirements.md 15.6節・TASK-061: 復元処理中（排他ロック取得中）は書込みを拒否する。
 */
export async function writeFileContent(
  rootPath: string,
  relativePath: string,
  content: string
): Promise<WriteFileContentResult> {
  if (await isRestoreLocked(rootPath)) {
    return { ok: false, reason: 'RESTORE_LOCKED' }
  }

  const resolved = await resolveRealPathWithinRoot(rootPath, relativePath)
  if (!resolved.ok) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }

  try {
    await atomicWriteFile(resolved.absolutePath, content)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: false, reason: 'PARENT_NOT_FOUND' }
    }
    throw error
  }
  return { ok: true }
}
