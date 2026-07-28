import { promises as fsPromises } from 'node:fs'
import path from 'node:path'

export interface PathResolutionSuccess {
  readonly ok: true
  readonly absolutePath: string
}

export interface PathResolutionFailure {
  readonly ok: false
  readonly reason: 'OUTSIDE_ROOT'
}

export type PathResolutionResult = PathResolutionSuccess | PathResolutionFailure

function isWithinRoot(normalizedRoot: string, candidate: string): boolean {
  if (candidate === normalizedRoot) {
    return true
  }
  const rootWithSep = normalizedRoot.endsWith(path.sep) ? normalizedRoot : normalizedRoot + path.sep
  return candidate.startsWith(rootWithSep)
}

/**
 * rootPathを基準に相対パスを正規化する。`..`を含むパストラバーサルや、
 * 絶対パスによるroot外の直接指定は拒否する（design.md 6.1節）。
 * ファイルシステムへはアクセスしない、純粋なパス文字列の検証。
 */
export function resolveWithinRoot(rootPath: string, relativePath: string): PathResolutionResult {
  const normalizedRoot = path.resolve(rootPath)
  const candidate = path.resolve(normalizedRoot, relativePath)

  if (!isWithinRoot(normalizedRoot, candidate)) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }

  return { ok: true, absolutePath: candidate }
}

/**
 * candidatePathから最も近い実在の祖先ディレクトリ・ファイルを探し、
 * そのパスと、まだ存在しない残りのパス要素を返す（新規作成予定パス向け）。
 */
async function findDeepestExistingAncestor(
  candidatePath: string
): Promise<{ existing: string; remainder: string[] }> {
  const remainder: string[] = []
  let current = candidatePath

  for (;;) {
    try {
      await fsPromises.access(current)
      return { existing: current, remainder }
    } catch {
      const parent = path.dirname(current)
      if (parent === current) {
        return { existing: current, remainder }
      }
      remainder.unshift(path.basename(current))
      current = parent
    }
  }
}

/**
 * rootPath基準の相対パスを解決したうえで、`fs.realpath`によりシンボリックリンクを
 * 解決し、実体がroot外を指していないかを検証する（design.md 6.2節、requirements.md 15.2節）。
 * candidatePathがまだ存在しない場合（新規作成予定パス）は、実在する祖先までを解決する。
 */
export async function resolveRealPathWithinRoot(
  rootPath: string,
  relativePath: string
): Promise<PathResolutionResult> {
  const syncResult = resolveWithinRoot(rootPath, relativePath)
  if (!syncResult.ok) {
    return syncResult
  }

  const normalizedRoot = path.resolve(rootPath)
  const realRoot = await fsPromises.realpath(normalizedRoot).catch(() => normalizedRoot)
  const { existing, remainder } = await findDeepestExistingAncestor(syncResult.absolutePath)
  const realExisting = await fsPromises.realpath(existing).catch(() => existing)
  const realCandidate = remainder.length > 0 ? path.join(realExisting, ...remainder) : realExisting

  if (!isWithinRoot(realRoot, realCandidate)) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }

  return { ok: true, absolutePath: realCandidate }
}
