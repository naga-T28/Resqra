import { createHash } from 'node:crypto'

export interface DiffFileInput {
  readonly content: Buffer | string
  readonly updatedAt?: string
}

export interface TextDiffLine {
  readonly type: 'added' | 'removed' | 'unchanged'
  readonly beforeLineNumber: number | null
  readonly afterLineNumber: number | null
  readonly content: string
}

export interface TextDiffResult {
  readonly kind: 'text'
  readonly lines: readonly TextDiffLine[]
}

export interface BinaryFileMetadata {
  readonly size: number
  readonly contentHash: string
  readonly updatedAt: string | null
}

export interface BinaryDiffResult {
  readonly kind: 'binary'
  readonly before: BinaryFileMetadata
  readonly after: BinaryFileMetadata
}

export type DiffResult = TextDiffResult | BinaryDiffResult

function toBuffer(content: Buffer | string): Buffer {
  return typeof content === 'string' ? Buffer.from(content, 'utf-8') : content
}

/** UTF-8デコード失敗の簡易判定に代えて、nullバイトの有無で判定する（git等と同様の簡易ヒューリスティック）。 */
function isBinaryBuffer(buffer: Buffer): boolean {
  return buffer.includes(0)
}

function computeContentHash(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

function buildTextDiffLines(
  beforeLines: readonly string[],
  afterLines: readonly string[]
): TextDiffLine[] {
  const matrix: number[][] = Array.from({ length: beforeLines.length + 1 }, () =>
    new Array<number>(afterLines.length + 1).fill(0)
  )
  for (let i = beforeLines.length - 1; i >= 0; i--) {
    for (let j = afterLines.length - 1; j >= 0; j--) {
      matrix[i][j] =
        beforeLines[i] === afterLines[j]
          ? matrix[i + 1][j + 1] + 1
          : Math.max(matrix[i + 1][j], matrix[i][j + 1])
    }
  }

  const lines: TextDiffLine[] = []
  let i = 0
  let j = 0
  while (i < beforeLines.length && j < afterLines.length) {
    if (beforeLines[i] === afterLines[j]) {
      lines.push({
        type: 'unchanged',
        beforeLineNumber: i + 1,
        afterLineNumber: j + 1,
        content: beforeLines[i]
      })
      i += 1
      j += 1
    } else if (matrix[i + 1][j] >= matrix[i][j + 1]) {
      lines.push({
        type: 'removed',
        beforeLineNumber: i + 1,
        afterLineNumber: null,
        content: beforeLines[i]
      })
      i += 1
    } else {
      lines.push({
        type: 'added',
        beforeLineNumber: null,
        afterLineNumber: j + 1,
        content: afterLines[j]
      })
      j += 1
    }
  }
  while (i < beforeLines.length) {
    lines.push({
      type: 'removed',
      beforeLineNumber: i + 1,
      afterLineNumber: null,
      content: beforeLines[i]
    })
    i += 1
  }
  while (j < afterLines.length) {
    lines.push({
      type: 'added',
      beforeLineNumber: null,
      afterLineNumber: j + 1,
      content: afterLines[j]
    })
    j += 1
  }
  return lines
}

/**
 * requirements.md 15.3節の差分計算。両方の内容がテキストとして扱える場合はLCSベースの
 * 行単位diffを、いずれかがバイナリと判定される場合はメタデータ差分を返す。
 * 名前変更・移動の検出、チェックポイント作成・履歴一覧UIとの統合は対象外（上位に委ねる）。
 * 実処理を`setImmediate`で次のマクロタスクへ回すことで、呼び出し元を同期的にブロックしない。
 */
export function computeDiff(before: DiffFileInput, after: DiffFileInput): Promise<DiffResult> {
  return new Promise((resolve) => {
    setImmediate(() => {
      const beforeBuffer = toBuffer(before.content)
      const afterBuffer = toBuffer(after.content)

      if (isBinaryBuffer(beforeBuffer) || isBinaryBuffer(afterBuffer)) {
        resolve({
          kind: 'binary',
          before: {
            size: beforeBuffer.length,
            contentHash: computeContentHash(beforeBuffer),
            updatedAt: before.updatedAt ?? null
          },
          after: {
            size: afterBuffer.length,
            contentHash: computeContentHash(afterBuffer),
            updatedAt: after.updatedAt ?? null
          }
        })
        return
      }

      const beforeLines = beforeBuffer.toString('utf-8').split(/\r?\n/)
      const afterLines = afterBuffer.toString('utf-8').split(/\r?\n/)
      resolve({ kind: 'text', lines: buildTextDiffLines(beforeLines, afterLines) })
    })
  })
}
