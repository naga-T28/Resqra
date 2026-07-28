import type { Migration } from './migration'
import { initialSchemaMigration } from './0001-initial-schema'

/** バージョン昇順で適用するマイグレーション一覧。 */
export const MIGRATIONS: readonly Migration[] = [initialSchemaMigration]

export type { Migration } from './migration'
