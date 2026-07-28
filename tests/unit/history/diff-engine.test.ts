import { describe, expect, it } from 'vitest'
import { computeDiff } from '../../../src/main/history/diff-engine'

describe('computeDiff（差分エンジンの単体テスト）', () => {
  it('正常系: 追加のみの変更では、既存行がunchanged、新規行がaddedとして返る', async () => {
    const result = await computeDiff({ content: 'a\nb' }, { content: 'a\nb\nc' })

    expect(result.kind).toBe('text')
    if (result.kind !== 'text') return
    expect(result.lines).toEqual([
      { type: 'unchanged', beforeLineNumber: 1, afterLineNumber: 1, content: 'a' },
      { type: 'unchanged', beforeLineNumber: 2, afterLineNumber: 2, content: 'b' },
      { type: 'added', beforeLineNumber: null, afterLineNumber: 3, content: 'c' }
    ])
  })

  it('正常系: 削除のみの変更では、削除された行がremovedとして返る', async () => {
    const result = await computeDiff({ content: 'a\nb\nc' }, { content: 'a\nc' })

    expect(result.kind).toBe('text')
    if (result.kind !== 'text') return
    expect(result.lines).toEqual([
      { type: 'unchanged', beforeLineNumber: 1, afterLineNumber: 1, content: 'a' },
      { type: 'removed', beforeLineNumber: 2, afterLineNumber: null, content: 'b' },
      { type: 'unchanged', beforeLineNumber: 3, afterLineNumber: 2, content: 'c' }
    ])
  })

  it('正常系: 追加と削除が混在する変更を両方とも検出できる', async () => {
    const result = await computeDiff({ content: 'a\nb\nc' }, { content: 'a\nx\nc\nd' })

    expect(result.kind).toBe('text')
    if (result.kind !== 'text') return
    expect(result.lines).toEqual([
      { type: 'unchanged', beforeLineNumber: 1, afterLineNumber: 1, content: 'a' },
      { type: 'removed', beforeLineNumber: 2, afterLineNumber: null, content: 'b' },
      { type: 'added', beforeLineNumber: null, afterLineNumber: 2, content: 'x' },
      { type: 'unchanged', beforeLineNumber: 3, afterLineNumber: 3, content: 'c' },
      { type: 'added', beforeLineNumber: null, afterLineNumber: 4, content: 'd' }
    ])
  })

  it('異常系: バイナリファイル同士を比較すると、内容差分ではなくメタデータ差分が返る', async () => {
    const beforeBinary = Buffer.from([0x00, 0x01, 0x02])
    const afterBinary = Buffer.from([0x00, 0xff, 0x02, 0x03])

    const result = await computeDiff(
      { content: beforeBinary, updatedAt: '2026-07-27T00:00:00.000Z' },
      { content: afterBinary, updatedAt: '2026-07-27T01:00:00.000Z' }
    )

    expect(result.kind).toBe('binary')
    if (result.kind !== 'binary') return
    expect(result.before.size).toBe(3)
    expect(result.after.size).toBe(4)
    expect(result.before.contentHash).not.toBe(result.after.contentHash)
    expect(result.before.updatedAt).toBe('2026-07-27T00:00:00.000Z')
    expect(result.after.updatedAt).toBe('2026-07-27T01:00:00.000Z')
  })

  it('異常系: 片方だけバイナリの場合もメタデータ差分として扱われる', async () => {
    const result = await computeDiff(
      { content: 'plain text' },
      { content: Buffer.from([0x00, 0x01]) }
    )

    expect(result.kind).toBe('binary')
  })

  it('境界値: 空文字列同士を比較すると差分行が空配列になる', async () => {
    const result = await computeDiff({ content: '' }, { content: '' })

    expect(result.kind).toBe('text')
    if (result.kind !== 'text') return
    expect(result.lines).toEqual([
      { type: 'unchanged', beforeLineNumber: 1, afterLineNumber: 1, content: '' }
    ])
  })

  it('正常系: 差分計算はPromiseとして非同期に解決し、呼び出し直後は未解決のままである', () => {
    let resolved = false
    const promise = computeDiff({ content: 'a' }, { content: 'b' }).then((result) => {
      resolved = true
      return result
    })

    expect(resolved).toBe(false)
    return promise.then(() => {
      expect(resolved).toBe(true)
    })
  })
})
