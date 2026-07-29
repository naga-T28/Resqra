import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { atomicWriteFile } from '../fs/atomic-write'

export type RestoreJournalStatus =
  'preparing' | 'ready' | 'applying' | 'completed' | 'failed' | 'rolling_back' | 'rolled_back'

export interface RestoreJournalFileState {
  readonly relativePath: string
  readonly applied: boolean
  readonly stagingPath: string | null
}

export interface RestoreJournal {
  readonly operationId: string
  readonly status: RestoreJournalStatus
  readonly files: readonly RestoreJournalFileState[]
  /**
   * この復元操作の実行前に自動作成された退避チェックポイント（`before_restore`種別）のID。
   * 存在しない場合は`null`（TASK-063の起動時ロールバック判定が、どの退避チェックポイントへ
   * 戻すべきかを判定するために使う、2026-07-28コードレビューFIX-004対応）。
   */
  readonly beforeRestoreCheckpointId: string | null
  /**
   * この復元操作が内容を復元しようとしている元のチェックポイントのID。存在しない場合は
   * `null`（TASK-063の起動時「再試行」判定が、どのmanifestを使って復元を再開すべきかを
   * 判定するために使う）。
   */
  readonly sourceCheckpointId: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

// design.md 7.7節が定める唯一の遷移経路: preparing → ready → applying →
// completed / failed / rolling_back → rolled_back。これ以外の遷移はすべて拒否する。
const ALLOWED_TRANSITIONS: Record<RestoreJournalStatus, readonly RestoreJournalStatus[]> = {
  preparing: ['ready'],
  ready: ['applying'],
  applying: ['completed', 'failed', 'rolling_back'],
  completed: [],
  failed: [],
  rolling_back: ['rolled_back'],
  rolled_back: []
}

export interface CreateRestoreJournalInput {
  readonly operationId: string
  readonly targetRelativePaths: readonly string[]
  readonly beforeRestoreCheckpointId?: string | null
  readonly sourceCheckpointId?: string | null
  readonly now?: string
}

/** design.md 7.7節のjournal初期状態（`preparing`）を作る純粋関数。 */
export function createRestoreJournal(input: CreateRestoreJournalInput): RestoreJournal {
  const now = input.now ?? new Date().toISOString()
  return {
    operationId: input.operationId,
    status: 'preparing',
    files: input.targetRelativePaths.map((relativePath) => ({
      relativePath,
      applied: false,
      stagingPath: null
    })),
    beforeRestoreCheckpointId: input.beforeRestoreCheckpointId ?? null,
    sourceCheckpointId: input.sourceCheckpointId ?? null,
    createdAt: now,
    updatedAt: now
  }
}

export interface TransitionRestoreJournalSuccess {
  readonly ok: true
  readonly journal: RestoreJournal
}

export interface TransitionRestoreJournalFailure {
  readonly ok: false
  readonly reason: 'INVALID_TRANSITION'
}

export type TransitionRestoreJournalResult =
  TransitionRestoreJournalSuccess | TransitionRestoreJournalFailure

/**
 * design.md 7.7節の状態機械の中核（純粋関数）。定義された遷移以外は拒否し、
 * 元のjournalを変更せずに返す。
 */
export function transitionRestoreJournal(
  journal: RestoreJournal,
  nextStatus: RestoreJournalStatus,
  now: string = new Date().toISOString()
): TransitionRestoreJournalResult {
  const allowed = ALLOWED_TRANSITIONS[journal.status]
  if (!allowed.includes(nextStatus)) {
    return { ok: false, reason: 'INVALID_TRANSITION' }
  }
  return { ok: true, journal: { ...journal, status: nextStatus, updatedAt: now } }
}

/** 対象ファイル1件の適用状態・ステージングパスを更新する（純粋関数）。 */
export function updateRestoreJournalFileState(
  journal: RestoreJournal,
  relativePath: string,
  update: Partial<Pick<RestoreJournalFileState, 'applied' | 'stagingPath'>>,
  now: string = new Date().toISOString()
): RestoreJournal {
  return {
    ...journal,
    files: journal.files.map((file) =>
      file.relativePath === relativePath ? { ...file, ...update } : file
    ),
    updatedAt: now
  }
}

export function getRestoreOperationDirPath(rootPath: string, operationId: string): string {
  return path.join(rootPath, '.researchflow', 'history', 'operations', operationId)
}

export function getRestoreJournalFilePath(rootPath: string, operationId: string): string {
  return path.join(getRestoreOperationDirPath(rootPath, operationId), 'journal.json')
}

/** `history/operations/<operationId>/journal.json`への原子的書込（design.md 7.7節）。 */
export async function writeRestoreJournal(
  rootPath: string,
  journal: RestoreJournal
): Promise<void> {
  const filePath = getRestoreJournalFilePath(rootPath, journal.operationId)
  await mkdir(path.dirname(filePath), { recursive: true })
  await atomicWriteFile(filePath, JSON.stringify(journal, null, 2))
}

/** 保存済みjournalファイルを読み込む。 */
export async function readRestoreJournal(
  rootPath: string,
  operationId: string
): Promise<RestoreJournal> {
  const raw = await readFile(getRestoreJournalFilePath(rootPath, operationId), 'utf-8')
  return JSON.parse(raw) as RestoreJournal
}
