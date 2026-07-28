import { describe, expect, it } from 'vitest'

// CIパイプライン（lint/typecheck/unit）が単体テストを実際に発見・実行できることを
// 確認するための疎通用テスト。実装対象のモジュールを持たない。
describe('CI smoke test', () => {
  it('正常系: テストランナーが成功を正しく判定できる', () => {
    expect(1 + 1).toBe(2)
  })

  it('異常系: テストランナーが例外を正しく検知できる', () => {
    expect(() => {
      throw new Error('ci-smoke expected failure')
    }).toThrow('ci-smoke expected failure')
  })
})
