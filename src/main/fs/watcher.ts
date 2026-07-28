import { promises as fsPromises } from 'node:fs'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import { createPathMatcher } from '../security/path-rules'
import { DEFAULT_TREE_EXCLUDED_PATTERNS } from './tree'

export type FileChangeType = 'added' | 'modified' | 'deleted'

export interface FileChangeEvent {
  readonly relativePath: string
  readonly changeType: FileChangeType
  readonly isDirectory: boolean
}

export type FileChangeListener = (event: FileChangeEvent) => void

export interface ProjectWatcher {
  onChanged(listener: FileChangeListener): () => void
  close(): Promise<void>
}

/**
 * プロジェクトルート配下をchokidarで監視する（design.md 6.5節、requirements.md 8.5節・15.2節）。
 * `followSymlinks: false`により、シンボリックリンク配下（プロジェクト外を指す可能性がある）を
 * 追跡しない。既定除外はTASK-015のファイルツリー表示と同じ`DEFAULT_TREE_EXCLUDED_PATTERNS`を再利用する。
 * 名前変更・移動はchokidarのネイティブイベントでは区別できないため、`deleted`+`added`の
 * 組として通知する（未解決事項に明記）。
 */
export async function createProjectWatcher(rootPath: string): Promise<ProjectWatcher> {
  const realRootPath = await fsPromises.realpath(rootPath).catch(() => rootPath)
  const excludedMatcher = createPathMatcher(DEFAULT_TREE_EXCLUDED_PATTERNS)
  const listeners = new Set<FileChangeListener>()

  function toRelativePath(absolutePath: string): string | null {
    const relativePath = path.relative(realRootPath, absolutePath)
    if (relativePath === '' || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
      return null
    }
    return relativePath
  }

  function emit(absolutePath: string, changeType: FileChangeType, isDirectory: boolean): void {
    const relativePath = toRelativePath(absolutePath)
    if (relativePath === null) {
      return
    }
    const event: FileChangeEvent = { relativePath, changeType, isDirectory }
    for (const listener of listeners) {
      listener(event)
    }
  }

  const watcher: FSWatcher = chokidar.watch(realRootPath, {
    ignoreInitial: true,
    followSymlinks: false,
    ignored: (candidatePath) => {
      const relativePath = toRelativePath(candidatePath)
      if (relativePath === null) {
        return candidatePath !== realRootPath
      }
      return excludedMatcher.matches(relativePath)
    }
  })

  watcher.on('add', (filePath) => emit(filePath, 'added', false))
  watcher.on('addDir', (dirPath) => emit(dirPath, 'added', true))
  watcher.on('change', (filePath) => emit(filePath, 'modified', false))
  watcher.on('unlink', (filePath) => emit(filePath, 'deleted', false))
  watcher.on('unlinkDir', (dirPath) => emit(dirPath, 'deleted', true))

  // 初期スキャン完了（chokidarの`ready`）を待ってから返すことで、呼び出し側が
  // 監視開始直後にファイルを変更しても取りこぼさないようにする。
  await new Promise<void>((resolve) => watcher.once('ready', resolve))

  return {
    onChanged(listener: FileChangeListener): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async close(): Promise<void> {
      await watcher.close()
      listeners.clear()
    }
  }
}
