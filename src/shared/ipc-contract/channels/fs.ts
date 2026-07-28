import { z } from 'zod'
import { defineIpcContract } from '../contract'
import {
  FS_LIST_DIRECTORY_CHANNEL,
  FS_CREATE_ENTRY_CHANNEL,
  FS_RENAME_ENTRY_CHANNEL,
  FS_DUPLICATE_ENTRY_CHANNEL,
  FS_DELETE_ENTRY_CHANNEL,
  FS_REVEAL_IN_FILE_MANAGER_CHANNEL,
  FS_READ_FILE_CHANNEL,
  FS_WRITE_FILE_CHANNEL,
  FS_ADD_FAVORITE_CHANNEL,
  FS_REMOVE_FAVORITE_CHANNEL,
  FS_LIST_FAVORITES_CHANNEL,
  FS_ENSURE_DAILY_NOTE_CHANNEL
} from './fs.channel'

export const fileTreeEntrySchema = z.object({
  name: z.string(),
  relativePath: z.string(),
  type: z.union([z.literal('file'), z.literal('directory')])
})

export type FileTreeEntry = z.infer<typeof fileTreeEntrySchema>

export const listDirectoryRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string()
})

export const listDirectoryResponseSchema = z.object({
  entries: z.array(fileTreeEntrySchema)
})

export type ListDirectoryRequest = z.infer<typeof listDirectoryRequestSchema>
export type ListDirectoryResponse = z.infer<typeof listDirectoryResponseSchema>

/**
 * ファイルツリーの1階層分を取得するIPC（requirements.md 8.1節・21章、design.md 6.6節）。
 * フォルダ展開のたびに`relativePath`を指定して呼び出す遅延読み込み方式。
 */
export const listDirectoryContract = defineIpcContract({
  channel: FS_LIST_DIRECTORY_CHANNEL,
  requestSchema: listDirectoryRequestSchema,
  responseSchema: listDirectoryResponseSchema
})

export const createEntryRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1),
  type: z.union([z.literal('file'), z.literal('directory')])
})

export const createEntryResponseSchema = z.object({})

export type CreateEntryRequest = z.infer<typeof createEntryRequestSchema>
export type CreateEntryResponse = z.infer<typeof createEntryResponseSchema>

/** ファイル・フォルダ作成IPC（requirements.md 8.1節）。 */
export const createEntryContract = defineIpcContract({
  channel: FS_CREATE_ENTRY_CHANNEL,
  requestSchema: createEntryRequestSchema,
  responseSchema: createEntryResponseSchema
})

export const renameEntryRequestSchema = z.object({
  rootPath: z.string().min(1),
  fromRelativePath: z.string().min(1),
  toRelativePath: z.string().min(1)
})

export const renameEntryResponseSchema = z.object({})

export type RenameEntryRequest = z.infer<typeof renameEntryRequestSchema>
export type RenameEntryResponse = z.infer<typeof renameEntryResponseSchema>

/** 名前変更・移動IPC（requirements.md 8.1節）。 */
export const renameEntryContract = defineIpcContract({
  channel: FS_RENAME_ENTRY_CHANNEL,
  requestSchema: renameEntryRequestSchema,
  responseSchema: renameEntryResponseSchema
})

export const duplicateEntryRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1)
})

export const duplicateEntryResponseSchema = z.object({
  relativePath: z.string()
})

export type DuplicateEntryRequest = z.infer<typeof duplicateEntryRequestSchema>
export type DuplicateEntryResponse = z.infer<typeof duplicateEntryResponseSchema>

/** 複製IPC（requirements.md 8.1節）。 */
export const duplicateEntryContract = defineIpcContract({
  channel: FS_DUPLICATE_ENTRY_CHANNEL,
  requestSchema: duplicateEntryRequestSchema,
  responseSchema: duplicateEntryResponseSchema
})

export const deleteEntryRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1)
})

export const deleteEntryResponseSchema = z.object({})

export type DeleteEntryRequest = z.infer<typeof deleteEntryRequestSchema>
export type DeleteEntryResponse = z.infer<typeof deleteEntryResponseSchema>

/** 削除（OSゴミ箱への移動）IPC（requirements.md 8.1節）。 */
export const deleteEntryContract = defineIpcContract({
  channel: FS_DELETE_ENTRY_CHANNEL,
  requestSchema: deleteEntryRequestSchema,
  responseSchema: deleteEntryResponseSchema
})

export const revealInFileManagerRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1)
})

export const revealInFileManagerResponseSchema = z.object({})

export type RevealInFileManagerRequest = z.infer<typeof revealInFileManagerRequestSchema>
export type RevealInFileManagerResponse = z.infer<typeof revealInFileManagerResponseSchema>

/** OS標準ファイラーで開くIPC（requirements.md 8.1節）。 */
export const revealInFileManagerContract = defineIpcContract({
  channel: FS_REVEAL_IN_FILE_MANAGER_CHANNEL,
  requestSchema: revealInFileManagerRequestSchema,
  responseSchema: revealInFileManagerResponseSchema
})

export const readFileRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1)
})

export const readFileResponseSchema = z.object({
  content: z.string()
})

export type ReadFileRequest = z.infer<typeof readFileRequestSchema>
export type ReadFileResponse = z.infer<typeof readFileResponseSchema>

/** ファイル内容読み込みIPC（requirements.md 8.2節）。 */
export const readFileContract = defineIpcContract({
  channel: FS_READ_FILE_CHANNEL,
  requestSchema: readFileRequestSchema,
  responseSchema: readFileResponseSchema
})

export const writeFileRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1),
  content: z.string()
})

export const writeFileResponseSchema = z.object({})

export type WriteFileRequest = z.infer<typeof writeFileRequestSchema>
export type WriteFileResponse = z.infer<typeof writeFileResponseSchema>

/** ファイル内容保存IPC（requirements.md 8.2節）。TASK-014の原子的書込みを利用する。 */
export const writeFileContract = defineIpcContract({
  channel: FS_WRITE_FILE_CHANNEL,
  requestSchema: writeFileRequestSchema,
  responseSchema: writeFileResponseSchema
})

export const addFavoriteRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1)
})

export const addFavoriteResponseSchema = z.object({})

export type AddFavoriteRequest = z.infer<typeof addFavoriteRequestSchema>
export type AddFavoriteResponse = z.infer<typeof addFavoriteResponseSchema>

/** お気に入り登録IPC（requirements.md 8.1節）。 */
export const addFavoriteContract = defineIpcContract({
  channel: FS_ADD_FAVORITE_CHANNEL,
  requestSchema: addFavoriteRequestSchema,
  responseSchema: addFavoriteResponseSchema
})

export const removeFavoriteRequestSchema = z.object({
  rootPath: z.string().min(1),
  relativePath: z.string().min(1)
})

export const removeFavoriteResponseSchema = z.object({})

export type RemoveFavoriteRequest = z.infer<typeof removeFavoriteRequestSchema>
export type RemoveFavoriteResponse = z.infer<typeof removeFavoriteResponseSchema>

/** お気に入り解除IPC（requirements.md 8.1節）。 */
export const removeFavoriteContract = defineIpcContract({
  channel: FS_REMOVE_FAVORITE_CHANNEL,
  requestSchema: removeFavoriteRequestSchema,
  responseSchema: removeFavoriteResponseSchema
})

export const listFavoritesRequestSchema = z.object({
  rootPath: z.string().min(1)
})

export const listFavoritesResponseSchema = z.object({
  relativePaths: z.array(z.string())
})

export type ListFavoritesRequest = z.infer<typeof listFavoritesRequestSchema>
export type ListFavoritesResponse = z.infer<typeof listFavoritesResponseSchema>

/** お気に入り一覧取得IPC（requirements.md 8.1節）。 */
export const listFavoritesContract = defineIpcContract({
  channel: FS_LIST_FAVORITES_CHANNEL,
  requestSchema: listFavoritesRequestSchema,
  responseSchema: listFavoritesResponseSchema
})

export const ensureDailyNoteRequestSchema = z.object({
  rootPath: z.string().min(1),
  date: z.string().min(1)
})

export const ensureDailyNoteResponseSchema = z.object({
  relativePath: z.string(),
  created: z.boolean()
})

export type EnsureDailyNoteRequest = z.infer<typeof ensureDailyNoteRequestSchema>
export type EnsureDailyNoteResponse = z.infer<typeof ensureDailyNoteResponseSchema>

/**
 * requirements.md 11.2節の日次記録確保IPC（TASK-051）。対象日のノートがなければ
 * テンプレート付きで新規作成し、既存の場合はそのまま`relativePath`を返す。
 */
export const ensureDailyNoteContract = defineIpcContract({
  channel: FS_ENSURE_DAILY_NOTE_CHANNEL,
  requestSchema: ensureDailyNoteRequestSchema,
  responseSchema: ensureDailyNoteResponseSchema
})

// Main→Rendererへのプッシュ通知payload（design.md 5.3節、requirements.md 8.5節・15.2節）。
// fs:changedはipcMain.handleの契約を持たないため、defineIpcContractではなくスキーマのみを公開する。
export const fileChangedEventSchema = z.object({
  relativePath: z.string(),
  changeType: z.union([z.literal('added'), z.literal('modified'), z.literal('deleted')]),
  isDirectory: z.boolean()
})

export type FileChangedEvent = z.infer<typeof fileChangedEventSchema>
