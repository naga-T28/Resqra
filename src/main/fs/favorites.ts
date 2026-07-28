export interface FavoritesStore {
  add(rootPath: string, relativePath: string): void
  remove(rootPath: string, relativePath: string): void
  list(rootPath: string): readonly string[]
  isFavorite(rootPath: string, relativePath: string): boolean
}

/**
 * requirements.md 8.1節のお気に入り登録。TASK-010の`active-project.ts`と同様、
 * プロジェクトごとの状態をメモリ内（`Map`）で保持するのみで、永続化は行わない
 * （永続化はTASK-012の`ProjectConfig`拡張として別タスクで対応予定）。
 */
export function createFavoritesStore(): FavoritesStore {
  const favoritesByRoot = new Map<string, Set<string>>()

  function getOrCreateSet(rootPath: string): Set<string> {
    let favorites = favoritesByRoot.get(rootPath)
    if (!favorites) {
      favorites = new Set()
      favoritesByRoot.set(rootPath, favorites)
    }
    return favorites
  }

  return {
    add(rootPath: string, relativePath: string): void {
      getOrCreateSet(rootPath).add(relativePath)
    },
    remove(rootPath: string, relativePath: string): void {
      favoritesByRoot.get(rootPath)?.delete(relativePath)
    },
    list(rootPath: string): readonly string[] {
      return Array.from(favoritesByRoot.get(rootPath) ?? []).sort()
    },
    isFavorite(rootPath: string, relativePath: string): boolean {
      return favoritesByRoot.get(rootPath)?.has(relativePath) ?? false
    }
  }
}
