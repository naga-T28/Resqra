import { promises as fsPromises } from 'node:fs'
import path from 'node:path'

export interface AcquireRestoreLockSuccess {
  readonly ok: true
}

export interface AcquireRestoreLockFailure {
  readonly ok: false
  readonly reason: 'ALREADY_LOCKED'
}

export type AcquireRestoreLockResult = AcquireRestoreLockSuccess | AcquireRestoreLockFailure

function getRestoreLockFilePath(rootPath: string): string {
  return path.join(rootPath, '.researchflow', 'history', 'locks', 'restore.lock')
}

/**
 * requirements.md 15.6節・design.md 7.7節の復元排他ロック（TASK-061）。TASK-059の調査結果に
 * 基づき、`fs.open`の`wx`フラグ（排他生成）でロックファイルを作成する。復元処理中は
 * アプリ内編集・チェックポイント作成・AI書き込み・別の復元処理を禁止するため、これらの
 * Main側関数が本モジュールの`isRestoreLocked`を呼び出して拒否判定を行う。
 */
export async function acquireRestoreLock(rootPath: string): Promise<AcquireRestoreLockResult> {
  const lockFilePath = getRestoreLockFilePath(rootPath)
  await fsPromises.mkdir(path.dirname(lockFilePath), { recursive: true })

  try {
    await fsPromises.writeFile(
      lockFilePath,
      JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }, null, 2),
      { flag: 'wx' }
    )
    return { ok: true }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return { ok: false, reason: 'ALREADY_LOCKED' }
    }
    throw error
  }
}

/** ロックが存在しない状態での解放も許容する（冪等）。 */
export async function releaseRestoreLock(rootPath: string): Promise<void> {
  await fsPromises.rm(getRestoreLockFilePath(rootPath), { force: true })
}

export async function isRestoreLocked(rootPath: string): Promise<boolean> {
  try {
    await fsPromises.access(getRestoreLockFilePath(rootPath))
    return true
  } catch {
    return false
  }
}
