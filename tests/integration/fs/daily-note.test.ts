import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ensureDailyNote } from '../../../src/main/fs/daily-note'

describe('ensureDailyNote（日次記録確保処理の統合テスト、TASK-051）', () => {
  let projectRootPath: string

  beforeEach(async () => {
    projectRootPath = await mkdtemp(path.join(tmpdir(), 'resqra-daily-note-test-'))
  })

  afterEach(async () => {
    await rm(projectRootPath, { recursive: true, force: true })
  })

  it('正常系: 存在しない日付の場合、10項目の見出しを含むテンプレート付きファイルが新規作成される', async () => {
    const result = await ensureDailyNote(projectRootPath, '2026-07-27')

    expect(result).toEqual({
      ok: true,
      relativePath: 'outputs/reports/daily/2026-07-27.md',
      created: true
    })

    const content = await readFile(
      path.join(projectRootPath, 'outputs/reports/daily/2026-07-27.md'),
      'utf-8'
    )
    for (const heading of [
      '今日行ったこと',
      '得られた結果',
      '読んだ資料',
      '分からなかった点',
      '作業を止めた理由',
      '次に確認する内容',
      '指導教員へ質問する内容',
      '作業時間',
      '関連TASK',
      '関連チェックポイント'
    ]) {
      expect(content).toContain(`## ${heading}`)
    }
  })

  it('正常系: 既存の日次記録がある場合は上書きせず、既存内容を保持する', async () => {
    const dailyDir = path.join(projectRootPath, 'outputs/reports/daily')
    await mkdir(dailyDir, { recursive: true })
    await writeFile(path.join(dailyDir, '2026-07-24.md'), '# 既存の内容\n\n変更しないこと', 'utf-8')

    const result = await ensureDailyNote(projectRootPath, '2026-07-24')

    expect(result).toEqual({
      ok: true,
      relativePath: 'outputs/reports/daily/2026-07-24.md',
      created: false
    })
    const content = await readFile(path.join(dailyDir, '2026-07-24.md'), 'utf-8')
    expect(content).toBe('# 既存の内容\n\n変更しないこと')
  })

  it('異常系: 不正な日付形式の場合はファイルを作成せずINVALID_DATEを返す', async () => {
    const result = await ensureDailyNote(projectRootPath, 'not-a-date')

    expect(result).toEqual({ ok: false, reason: 'INVALID_DATE' })
  })
})
