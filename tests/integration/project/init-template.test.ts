import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { initializeProjectFromTemplate } from '../../../src/main/project/init-template'
import { PROJECT_TEMPLATES } from '../../../src/shared/types/project-templates'

async function exists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath)
    return true
  } catch {
    return false
  }
}

describe('initializeProjectFromTemplate（初期化テンプレートの統合テスト）', () => {
  let workDir: string
  let projectRootPath: string

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-init-template-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it.each(PROJECT_TEMPLATES.map((template) => [template.id, template] as const))(
    '正常系: テンプレート「%s」を適用すると、定義されたすべてのディレクトリ・ファイルが作成される',
    async (_id, template) => {
      const result = await initializeProjectFromTemplate(projectRootPath, template.id)

      expect(result.ok).toBe(true)
      if (!result.ok) return

      expect(result.createdRelativePaths.sort()).toEqual(
        template.entries.map((entry) => entry.relativePath).sort()
      )

      for (const entry of template.entries) {
        const absolutePath = path.join(projectRootPath, entry.relativePath)
        expect(await exists(absolutePath)).toBe(true)
        if (entry.type === 'file' && entry.initialContent) {
          const content = await readFile(absolutePath, 'utf-8')
          expect(content).toBe(entry.initialContent)
        }
      }
    }
  )

  it('正常系: 承認前（initializeProjectFromTemplate呼び出し前）はファイルが一切作成されない', async () => {
    const entries = await readdir(projectRootPath)

    expect(entries).toEqual([])
  })

  it('異常系: 存在しないtemplateIdを指定するとTEMPLATE_NOT_FOUNDが返り、何も作成されない', async () => {
    const result = await initializeProjectFromTemplate(projectRootPath, 'does-not-exist')

    expect(result).toEqual({ ok: false, reason: 'TEMPLATE_NOT_FOUND' })
    const entries = await readdir(projectRootPath)
    expect(entries).toEqual([])
  })

  it('異常系: 既に同名のディレクトリが存在する場合はALREADY_EXISTSが返る', async () => {
    await mkdir(path.join(projectRootPath, 'tasks'), { recursive: true })

    const result = await initializeProjectFromTemplate(projectRootPath, 'minimal')

    expect(result).toEqual({
      ok: false,
      reason: 'ALREADY_EXISTS',
      failedRelativePath: 'tasks'
    })
  })

  it('異常系: ディレクトリ作成後にファイル作成で衝突すると、それ以前に作成済みのディレクトリはそのまま残る（ロールバックしない）', async () => {
    // 'minimal'テンプレートの順序（ディレクトリ→ファイル）どおり、'tasks'ディレクトリの
    // 作成自体は成功し、その後の'README.md'作成で既存ファイルと衝突するケースを検証する。
    await writeFile(path.join(projectRootPath, 'README.md'), 'existing content', 'utf-8')

    const result = await initializeProjectFromTemplate(projectRootPath, 'minimal')

    expect(result).toEqual({
      ok: false,
      reason: 'ALREADY_EXISTS',
      failedRelativePath: 'README.md'
    })
    // ロールバックしない方針（未解決事項）のとおり、先に作成済みの'tasks'はそのまま残る
    expect(await exists(path.join(projectRootPath, 'tasks'))).toBe(true)
  })
})
