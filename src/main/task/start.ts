import path from 'node:path'
import { readFileContent, writeFileContent } from '../fs/file-content'
import { extractTaskId } from './id-generator'
import { listTaskFileNames } from './task-index'

const FRONT_MATTER_BLOCK_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/
const STATUS_FIELD_PATTERN = /^status:\s*.*$/m

const ROOT_CONTEXT_FILE_NAMES = ['AGENTS.md', 'PROGRESS.md', 'ROADMAP.md', 'DECISIONS.md'] as const

export interface TaskStartContext {
  readonly agentsMd: string
  readonly progressMd: string
  readonly roadmapMd: string
  readonly decisionsMd: string
  readonly taskContent: string
  readonly taskRelativePath: string
  /** requirements.md 10.5節の「AIへ渡すコンテキスト候補」。実際の送信は別タスクで実装する。 */
  readonly contextFileCandidates: readonly string[]
}

async function readOptionalRootFile(rootPath: string, fileName: string): Promise<string> {
  const result = await readFileContent(rootPath, fileName)
  return result.ok ? result.content : ''
}

async function findTaskRelativePath(rootPath: string, taskId: string): Promise<string | null> {
  const fileNames = await listTaskFileNames(path.join(rootPath, 'tasks'))
  const taskFileName = fileNames.find((fileName) => extractTaskId(fileName) === taskId)
  return taskFileName ? `tasks/${taskFileName}` : null
}

export interface GetTaskStartContextSuccess {
  readonly ok: true
  readonly context: TaskStartContext
}

export interface GetTaskStartContextFailure {
  readonly ok: false
  readonly reason: 'TASK_NOT_FOUND'
}

export type GetTaskStartContextResult = GetTaskStartContextSuccess | GetTaskStartContextFailure

/**
 * requirements.md 10.5節・AC-003のTASK開始時の文脈確認。プロジェクトルート直下に
 * 存在しないファイル（`ROADMAP.md`/`DECISIONS.md`等）はエラーにせず空文字列として扱う。
 */
export async function getTaskStartContext(
  rootPath: string,
  taskId: string
): Promise<GetTaskStartContextResult> {
  const taskRelativePath = await findTaskRelativePath(rootPath, taskId)
  if (!taskRelativePath) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  const taskContentResult = await readFileContent(rootPath, taskRelativePath)
  if (!taskContentResult.ok) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  const [agentsMd, progressMd, roadmapMd, decisionsMd] = await Promise.all(
    ROOT_CONTEXT_FILE_NAMES.map((fileName) => readOptionalRootFile(rootPath, fileName))
  )

  return {
    ok: true,
    context: {
      agentsMd,
      progressMd,
      roadmapMd,
      decisionsMd,
      taskContent: taskContentResult.content,
      taskRelativePath,
      contextFileCandidates: [...ROOT_CONTEXT_FILE_NAMES, taskRelativePath]
    }
  }
}

function setStatusInFrontMatter(content: string, status: string): string | null {
  const match = FRONT_MATTER_BLOCK_PATTERN.exec(content)
  if (!match) {
    return null
  }
  const frontMatterBody = match[1]
  if (!STATUS_FIELD_PATTERN.test(frontMatterBody)) {
    return null
  }
  const updatedFrontMatterBody = frontMatterBody.replace(STATUS_FIELD_PATTERN, `status: ${status}`)
  const bodyStart = match.index + match[0].indexOf(frontMatterBody)
  const bodyEnd = bodyStart + frontMatterBody.length
  return content.slice(0, bodyStart) + updatedFrontMatterBody + content.slice(bodyEnd)
}

export interface StartTaskSuccess {
  readonly ok: true
}

export interface StartTaskFailure {
  readonly ok: false
  readonly reason: 'TASK_NOT_FOUND' | 'NO_FRONT_MATTER'
}

export type StartTaskResult = StartTaskSuccess | StartTaskFailure

/**
 * requirements.md 10.5節手順8: ユーザー承認後にTASK状態を`in_progress`へ変更する。
 * Front MatterのYAML自体はTASK-031と同様パースせず、`status:`行を文字列置換する
 * 最小実装とする。
 */
export async function startTask(rootPath: string, taskId: string): Promise<StartTaskResult> {
  const taskRelativePath = await findTaskRelativePath(rootPath, taskId)
  if (!taskRelativePath) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  const readResult = await readFileContent(rootPath, taskRelativePath)
  if (!readResult.ok) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  const updatedContent = setStatusInFrontMatter(readResult.content, 'in_progress')
  if (updatedContent === null) {
    return { ok: false, reason: 'NO_FRONT_MATTER' }
  }

  const writeResult = await writeFileContent(rootPath, taskRelativePath, updatedContent)
  if (!writeResult.ok) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  return { ok: true }
}
