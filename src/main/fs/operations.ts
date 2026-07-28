import { promises as fsPromises } from 'node:fs'
import path from 'node:path'
import { shell } from 'electron'
import { resolveRealPathWithinRoot } from '../security/path-guard'

export interface OperationSuccess {
  readonly ok: true
}

export interface DuplicateEntrySuccess {
  readonly ok: true
  readonly relativePath: string
}

export interface OperationFailure {
  readonly ok: false
  readonly reason: 'OUTSIDE_ROOT' | 'NOT_FOUND' | 'ALREADY_EXISTS'
}

export type OperationResult = OperationSuccess | OperationFailure
export type DuplicateEntryResult = DuplicateEntrySuccess | OperationFailure

export type TrashItemFn = (absolutePath: string) => Promise<void>
export type ShowItemInFolderFn = (absolutePath: string) => void

async function resolveWithinProject(
  rootPath: string,
  relativePath: string
): Promise<{ ok: true; absolutePath: string } | OperationFailure> {
  const resolved = await resolveRealPathWithinRoot(rootPath, relativePath)
  if (!resolved.ok) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }
  return { ok: true, absolutePath: resolved.absolutePath }
}

async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await fsPromises.access(absolutePath)
    return true
  } catch {
    return false
  }
}

/** ファイル・フォルダの新規作成（requirements.md 8.1節）。 */
export async function createEntry(
  rootPath: string,
  relativePath: string,
  type: 'file' | 'directory'
): Promise<OperationResult> {
  const resolved = await resolveWithinProject(rootPath, relativePath)
  if (!resolved.ok) {
    return resolved
  }

  try {
    if (type === 'directory') {
      await fsPromises.mkdir(resolved.absolutePath)
    } else {
      await fsPromises.writeFile(resolved.absolutePath, '', { flag: 'wx' })
    }
    return { ok: true }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return { ok: false, reason: 'ALREADY_EXISTS' }
    }
    throw error
  }
}

/** 名前変更・移動（requirements.md 8.1節）。両者とも同じパス変更操作として扱う。 */
export async function renameEntry(
  rootPath: string,
  fromRelativePath: string,
  toRelativePath: string
): Promise<OperationResult> {
  const from = await resolveWithinProject(rootPath, fromRelativePath)
  if (!from.ok) {
    return from
  }
  const to = await resolveWithinProject(rootPath, toRelativePath)
  if (!to.ok) {
    return to
  }

  if (!(await pathExists(from.absolutePath))) {
    return { ok: false, reason: 'NOT_FOUND' }
  }
  if (await pathExists(to.absolutePath)) {
    return { ok: false, reason: 'ALREADY_EXISTS' }
  }

  await fsPromises.rename(from.absolutePath, to.absolutePath)
  return { ok: true }
}

async function findAvailableDuplicateName(rootPath: string, relativePath: string): Promise<string> {
  const dir = path.dirname(relativePath)
  const ext = path.extname(relativePath)
  const base = path.basename(relativePath, ext)

  for (let attempt = 1; attempt <= 1000; attempt++) {
    const suffix = attempt === 1 ? ' copy' : ` copy ${attempt}`
    const candidateName = `${base}${suffix}${ext}`
    const candidateRelativePath = dir === '.' ? candidateName : `${dir}/${candidateName}`
    const resolved = await resolveRealPathWithinRoot(rootPath, candidateRelativePath)
    if (resolved.ok && !(await pathExists(resolved.absolutePath))) {
      return candidateRelativePath
    }
  }
  throw new Error(`could not find an available duplicate name for: ${relativePath}`)
}

/** 複製（requirements.md 8.1節）。ファイル・フォルダのいずれも再帰的にコピーする。 */
export async function duplicateEntry(
  rootPath: string,
  relativePath: string
): Promise<DuplicateEntryResult> {
  const source = await resolveWithinProject(rootPath, relativePath)
  if (!source.ok) {
    return source
  }
  if (!(await pathExists(source.absolutePath))) {
    return { ok: false, reason: 'NOT_FOUND' }
  }

  const newRelativePath = await findAvailableDuplicateName(rootPath, relativePath)
  const destination = await resolveWithinProject(rootPath, newRelativePath)
  if (!destination.ok) {
    return destination
  }

  await fsPromises.cp(source.absolutePath, destination.absolutePath, { recursive: true })
  return { ok: true, relativePath: newRelativePath }
}

/**
 * 削除（requirements.md 8.1節）。既定でOSのゴミ箱へ移動し、完全削除は行わない
 * （design.md 6.4節・実装方針）。`trashItem`は本番ではElectronの`shell.trashItem`を使うが、
 * テストからはNode/Electron非依存のフェイク実装を注入できる。
 */
export async function deleteEntry(
  rootPath: string,
  relativePath: string,
  trashItem: TrashItemFn = shell.trashItem
): Promise<OperationResult> {
  const resolved = await resolveWithinProject(rootPath, relativePath)
  if (!resolved.ok) {
    return resolved
  }
  if (!(await pathExists(resolved.absolutePath))) {
    return { ok: false, reason: 'NOT_FOUND' }
  }

  await trashItem(resolved.absolutePath)
  return { ok: true }
}

/** OS標準ファイラーで開く（requirements.md 8.1節）。 */
export async function revealInFileManager(
  rootPath: string,
  relativePath: string,
  showItemInFolder: ShowItemInFolderFn = shell.showItemInFolder
): Promise<OperationResult> {
  const resolved = await resolveWithinProject(rootPath, relativePath)
  if (!resolved.ok) {
    return resolved
  }
  if (!(await pathExists(resolved.absolutePath))) {
    return { ok: false, reason: 'NOT_FOUND' }
  }

  showItemInFolder(resolved.absolutePath)
  return { ok: true }
}
