const TASK_ID_PATTERN = /^(TASK-(\d+))(?:-|\.|$)/

const TASK_ID_MIN_DIGITS = 3

/** ファイル名（`TASK-XXX-slug.md`等）からTASK IDを抽出する。一致しない場合は`null`。 */
export function extractTaskId(fileName: string): string | null {
  const match = TASK_ID_PATTERN.exec(fileName)
  return match ? match[1] : null
}

function extractTaskNumber(fileName: string): number | null {
  const match = TASK_ID_PATTERN.exec(fileName)
  return match ? Number(match[2]) : null
}

/**
 * requirements.md 10.4節の連番ID自動提案。既存TASKファイル名一覧から採番済みの
 * 最大番号を求め、その次の番号を提案する（歯抜けは埋めない）。
 */
export function suggestNextTaskId(existingFileNames: readonly string[]): string {
  let maxNumber = 0
  for (const fileName of existingFileNames) {
    const number = extractTaskNumber(fileName)
    if (number !== null && number > maxNumber) {
      maxNumber = number
    }
  }
  const nextNumber = maxNumber + 1
  return `TASK-${String(nextNumber).padStart(TASK_ID_MIN_DIGITS, '0')}`
}

/** requirements.md 10.4節の重複ID検知。指定したTASK IDが既存一覧に既に存在するかを判定する。 */
export function isDuplicateTaskId(taskId: string, existingFileNames: readonly string[]): boolean {
  return existingFileNames.some((fileName) => extractTaskId(fileName) === taskId)
}
