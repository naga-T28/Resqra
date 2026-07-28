import { createEntry } from '../fs/operations'
import { writeFileContent } from '../fs/file-content'
import { getProjectTemplate, type ProjectTemplateEntry } from '../../shared/types/project-templates'

export interface InitializeProjectSuccess {
  readonly ok: true
  readonly createdRelativePaths: readonly string[]
}

export interface InitializeProjectFailure {
  readonly ok: false
  readonly reason:
    'TEMPLATE_NOT_FOUND' | 'OUTSIDE_ROOT' | 'NOT_FOUND' | 'ALREADY_EXISTS' | 'WRITE_FAILED'
  readonly failedRelativePath?: string
}

export type InitializeProjectResult = InitializeProjectSuccess | InitializeProjectFailure

/**
 * requirements.md 7.3節の初期化テンプレート適用。呼び出し側（Renderer）が承認を
 * 得た後にのみこの関数を呼ぶことで、「承認前はファイルが一切作成されない」を担保する。
 * ディレクトリを先に作成してからファイルを作成し、TASK-016の`createEntry`を1件ずつ
 * 呼び出す。初期内容があるファイルはTASK-022の`writeFileContent`で書き込む。
 * 生成失敗時のロールバックは行わない（未解決事項として記録）。
 */
export async function initializeProjectFromTemplate(
  rootPath: string,
  templateId: string
): Promise<InitializeProjectResult> {
  const template = getProjectTemplate(templateId)
  if (!template) {
    return { ok: false, reason: 'TEMPLATE_NOT_FOUND' }
  }

  const orderedEntries: readonly ProjectTemplateEntry[] = [
    ...template.entries.filter((entry) => entry.type === 'directory'),
    ...template.entries.filter((entry) => entry.type === 'file')
  ]

  const createdRelativePaths: string[] = []

  for (const entry of orderedEntries) {
    const createResult = await createEntry(rootPath, entry.relativePath, entry.type)
    if (!createResult.ok) {
      return { ok: false, reason: createResult.reason, failedRelativePath: entry.relativePath }
    }
    createdRelativePaths.push(entry.relativePath)

    if (entry.type === 'file' && entry.initialContent) {
      const writeResult = await writeFileContent(rootPath, entry.relativePath, entry.initialContent)
      if (!writeResult.ok) {
        return { ok: false, reason: 'WRITE_FAILED', failedRelativePath: entry.relativePath }
      }
    }
  }

  return { ok: true, createdRelativePaths }
}
