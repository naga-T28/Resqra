import path from 'node:path'
import { createEntry } from '../fs/operations'
import { writeFileContent } from '../fs/file-content'
import { createTaskTemplate } from './template'
import { isDuplicateTaskId, suggestNextTaskId } from './id-generator'
import { listTaskFileNames } from './task-index'

/** requirements.md 10.4節の連番ID自動提案。TASK一覧を再走査してから提案する。 */
export async function suggestTaskId(rootPath: string): Promise<string> {
  const existingFileNames = await listTaskFileNames(path.join(rootPath, 'tasks'))
  return suggestNextTaskId(existingFileNames)
}

export interface CreateTaskInput {
  readonly id: string
  readonly title: string
  readonly slug: string
}

export interface CreateTaskSuccess {
  readonly ok: true
  readonly relativePath: string
}

export interface CreateTaskFailure {
  readonly ok: false
  readonly reason: 'DUPLICATE_ID' | 'OUTSIDE_ROOT' | 'ALREADY_EXISTS'
}

export type CreateTaskResult = CreateTaskSuccess | CreateTaskFailure

/**
 * requirements.md 10.4節のTASK作成。呼び出し直前に既存ファイル名一覧を再走査して重複IDを
 * 検知したうえで（`suggestTaskId`提示後に他のTASKが作成された場合にも対応するため）、
 * TASK-016の`createEntry`でファイルを作成し、TASK-023の`createTaskTemplate`が返す
 * 標準テンプレートをTASK-022の`writeFileContent`で書き込む。
 */
export async function createTask(
  rootPath: string,
  input: CreateTaskInput
): Promise<CreateTaskResult> {
  const existingFileNames = await listTaskFileNames(path.join(rootPath, 'tasks'))
  if (isDuplicateTaskId(input.id, existingFileNames)) {
    return { ok: false, reason: 'DUPLICATE_ID' }
  }

  const relativePath = `tasks/${input.id}-${input.slug}.md`

  const createResult = await createEntry(rootPath, relativePath, 'file')
  if (!createResult.ok) {
    return {
      ok: false,
      reason: createResult.reason === 'ALREADY_EXISTS' ? 'ALREADY_EXISTS' : 'OUTSIDE_ROOT'
    }
  }

  const created = new Date().toISOString().slice(0, 10)
  const content = createTaskTemplate({
    id: input.id,
    title: input.title,
    status: 'backlog',
    created
  })
  const writeResult = await writeFileContent(rootPath, relativePath, content)
  if (!writeResult.ok) {
    return { ok: false, reason: 'OUTSIDE_ROOT' }
  }

  return { ok: true, relativePath }
}
