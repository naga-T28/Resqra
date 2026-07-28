import path from 'node:path'
import { readFileContent, writeFileContent } from '../fs/file-content'
import { extractTaskId } from './id-generator'
import { listTaskFileNames } from './task-index'

const FRONT_MATTER_BLOCK_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/
const STATUS_FIELD_PATTERN = /^status:\s*.*$/m

async function findTaskRelativePath(rootPath: string, taskId: string): Promise<string | null> {
  const fileNames = await listTaskFileNames(path.join(rootPath, 'tasks'))
  const taskFileName = fileNames.find((fileName) => extractTaskId(fileName) === taskId)
  return taskFileName ? `tasks/${taskFileName}` : null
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

export interface CompleteTaskSuccess {
  readonly ok: true
}

export interface CompleteTaskFailure {
  readonly ok: false
  readonly reason: 'TASK_NOT_FOUND' | 'NO_FRONT_MATTER'
}

export type CompleteTaskResult = CompleteTaskSuccess | CompleteTaskFailure

/**
 * requirements.md 10.6節手順: TASK完了時にFront Matterの`status`を`done`へ変更する。
 * TASK-038の`startTask`と同じ方式（正規表現による`status:`行の置換）を用いる。
 * 完了条件未達時の理由記録・テスト結果・チェックポイント作成要否の確認はRenderer側
 * （`CompleteTaskWizard.tsx`）の役割であり、本関数は状態変更のみを担う。
 */
export async function completeTask(rootPath: string, taskId: string): Promise<CompleteTaskResult> {
  const taskRelativePath = await findTaskRelativePath(rootPath, taskId)
  if (!taskRelativePath) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  const readResult = await readFileContent(rootPath, taskRelativePath)
  if (!readResult.ok) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  const updatedContent = setStatusInFrontMatter(readResult.content, 'done')
  if (updatedContent === null) {
    return { ok: false, reason: 'NO_FRONT_MATTER' }
  }

  const writeResult = await writeFileContent(rootPath, taskRelativePath, updatedContent)
  if (!writeResult.ok) {
    return { ok: false, reason: 'TASK_NOT_FOUND' }
  }

  return { ok: true }
}
