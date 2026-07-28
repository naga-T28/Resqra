import { describe, expect, it } from 'vitest'
import { createFavoritesStore } from '../../../src/main/fs/favorites'

describe('createFavoritesStore（お気に入り登録の統合テスト）', () => {
  it('正常系: 登録したパスがisFavorite/listに反映される', () => {
    const store = createFavoritesStore()

    store.add('/root', 'notes/a.md')

    expect(store.isFavorite('/root', 'notes/a.md')).toBe(true)
    expect(store.list('/root')).toEqual(['notes/a.md'])
  })

  it('正常系: 登録解除するとisFavorite/listから除外される', () => {
    const store = createFavoritesStore()
    store.add('/root', 'notes/a.md')

    store.remove('/root', 'notes/a.md')

    expect(store.isFavorite('/root', 'notes/a.md')).toBe(false)
    expect(store.list('/root')).toEqual([])
  })

  it('正常系: 複数件登録すると名前順でlistに反映される', () => {
    const store = createFavoritesStore()
    store.add('/root', 'b.md')
    store.add('/root', 'a.md')

    expect(store.list('/root')).toEqual(['a.md', 'b.md'])
  })

  it('異常系: 存在しないパスの登録解除は例外を投げず、既存の状態も変化しない', () => {
    const store = createFavoritesStore()
    store.add('/root', 'a.md')

    expect(() => store.remove('/root', 'does-not-exist.md')).not.toThrow()
    expect(store.list('/root')).toEqual(['a.md'])
  })

  it('異常系: 未登録rootPathのlist/isFavoriteは空・falseを返す', () => {
    const store = createFavoritesStore()

    expect(store.list('/unknown-root')).toEqual([])
    expect(store.isFavorite('/unknown-root', 'a.md')).toBe(false)
  })

  it('境界値: プロジェクト（rootPath）ごとに状態が独立している', () => {
    const store = createFavoritesStore()
    store.add('/root-a', 'shared-name.md')

    expect(store.isFavorite('/root-a', 'shared-name.md')).toBe(true)
    expect(store.isFavorite('/root-b', 'shared-name.md')).toBe(false)
  })
})
