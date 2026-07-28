import { z } from 'zod'
import { defineIpcContract } from '../contract'
import { SEARCH_QUERY_CHANNEL } from './search.channel'

export const searchResultEntrySchema = z.object({
  relativePath: z.string(),
  fileName: z.string(),
  excerpt: z.string()
})

export type SearchResultEntryPayload = z.infer<typeof searchResultEntrySchema>

export const searchQueryRequestSchema = z.object({
  rootPath: z.string().min(1),
  keyword: z.string().min(1)
})

export const searchQueryResponseSchema = z.object({
  results: z.array(searchResultEntrySchema)
})

export type SearchQueryRequest = z.infer<typeof searchQueryRequestSchema>
export type SearchQueryResponse = z.infer<typeof searchQueryResponseSchema>

/**
 * requirements.md 16.1節・16.2節のプロジェクト内検索実行IPC（TASK-057）。
 * 既定では現在のプロジェクト（`rootPath`）以外を検索しない。
 */
export const searchQueryContract = defineIpcContract({
  channel: SEARCH_QUERY_CHANNEL,
  requestSchema: searchQueryRequestSchema,
  responseSchema: searchQueryResponseSchema
})
