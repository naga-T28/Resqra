import { promises as fsPromises } from 'node:fs'
import path from 'node:path'
import { resolveRealPathWithinRoot } from '../security/path-guard'
import { atomicWriteFile } from './atomic-write'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export interface ResolveDailyNoteRelativePathSuccess {
  readonly ok: true
  readonly relativePath: string
}

export interface ResolveDailyNoteRelativePathFailure {
  readonly ok: false
  readonly reason: 'INVALID_DATE'
}

export type ResolveDailyNoteRelativePathResult =
  ResolveDailyNoteRelativePathSuccess | ResolveDailyNoteRelativePathFailure

/**
 * requirements.md 11.2節の日次記録保存先を解決する純粋関数。TASK-051時点では
 * `outputs/reports/daily/`固定とし、`meetings/`との切替（プロジェクト設定連携）は対象外
 * とする（今回行わないこと節）。
 */
export function resolveDailyNoteRelativePath(date: string): ResolveDailyNoteRelativePathResult {
  if (!DATE_PATTERN.test(date)) {
    return { ok: false, reason: 'INVALID_DATE' }
  }
  return { ok: true, relativePath: `outputs/reports/daily/${date}.md` }
}

function buildDailyNoteTemplate(date: string): string {
  return [
    '---',
    `date: ${date}`,
    '---',
    '',
    `# 日次記録 ${date}`,
    '',
    '## 今日行ったこと',
    '',
    '## 得られた結果',
    '',
    '## 読んだ資料',
    '',
    '## 分からなかった点',
    '',
    '## 作業を止めた理由',
    '',
    '## 次に確認する内容',
    '',
    '## 指導教員へ質問する内容',
    '',
    '## 作業時間',
    '',
    '## 関連TASK',
    '',
    '## 関連チェックポイント',
    ''
  ].join('\n')
}

export interface EnsureDailyNoteSuccess {
  readonly ok: true
  readonly relativePath: string
  readonly created: boolean
}

export interface EnsureDailyNoteFailure {
  readonly ok: false
  readonly reason: 'INVALID_DATE' | 'OUTSIDE_ROOT'
}

export type EnsureDailyNoteResult = EnsureDailyNoteSuccess | EnsureDailyNoteFailure

/**
 * requirements.md 11.2節の日次記録確保処理（TASK-051）。対象日のノートが存在しない場合、
 * 10項目を見出しとして含む初期テンプレートを新規作成する。既存ファイルは上書きしない。
 */
export async function ensureDailyNote(
  rootPath: string,
  date: string
): Promise<EnsureDailyNoteResult> {
  const resolved = resolveDailyNoteRelativePath(date)
  if (!resolved.ok) {
    return resolved
  }

  const resolvedPath = await resolveRealPathWithinRoot(rootPath, resolved.relativePath)
  if (!resolvedPath.ok) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }

  const alreadyExists = await fsPromises
    .access(resolvedPath.absolutePath)
    .then(() => true)
    .catch(() => false)

  if (!alreadyExists) {
    await fsPromises.mkdir(path.dirname(resolvedPath.absolutePath), { recursive: true })
    await atomicWriteFile(resolvedPath.absolutePath, buildDailyNoteTemplate(date))
  }

  return { ok: true, relativePath: resolved.relativePath, created: !alreadyExists }
}
