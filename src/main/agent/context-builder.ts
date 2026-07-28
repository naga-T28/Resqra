import { resolveRealPathWithinRoot } from '../security/path-guard'

export interface BuildContextFileListInput {
  readonly candidates: readonly string[]
  readonly excludedPaths: readonly string[]
  readonly additionalPaths: readonly string[]
}

/**
 * requirements.md 13.3節のコンテキストファイル最終確定。既定候補（TASK-038の
 * `contextFileCandidates`）から除外指定分を取り除き、承認済みの追加パスを
 * 重複させずに合流させる。ファイルシステムへはアクセスしない純粋関数。
 */
export function buildContextFileList(input: BuildContextFileListInput): readonly string[] {
  const included = input.candidates.filter((candidate) => !input.excludedPaths.includes(candidate))
  const result = [...included]
  for (const additionalPath of input.additionalPaths) {
    if (!result.includes(additionalPath)) {
      result.push(additionalPath)
    }
  }
  return result
}

/**
 * requirements.md 6.4節のプロジェクト外ファイル警告。TASK-005の
 * `resolveRealPathWithinRoot`（シンボリックリンク解決込み）で、ユーザーが追加しようと
 * するパスがプロジェクトルート外を指すかどうかを判定する。
 */
export async function isPathOutsideProjectRoot(
  rootPath: string,
  candidatePath: string
): Promise<boolean> {
  const result = await resolveRealPathWithinRoot(rootPath, candidatePath)
  return !result.ok
}
