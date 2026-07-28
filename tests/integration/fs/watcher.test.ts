import { mkdir, mkdtemp, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createProjectWatcher,
  type FileChangeEvent,
  type ProjectWatcher
} from '../../../src/main/fs/watcher'

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('timed out waiting for condition')
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

describe('createProjectWatcher（ファイル変更監視の統合テスト）', () => {
  let workDir: string
  let projectRootPath: string
  const watchers: ProjectWatcher[] = []

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), 'resqra-watcher-test-'))
    projectRootPath = path.join(workDir, 'my-project')
    await mkdir(projectRootPath, { recursive: true })
  })

  afterEach(async () => {
    await Promise.all(watchers.map((watcher) => watcher.close()))
    watchers.length = 0
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: 外部でファイルを新規作成すると、addedイベントが発火する', async () => {
    const watcher = await createProjectWatcher(projectRootPath)
    watchers.push(watcher)
    const events: FileChangeEvent[] = []
    watcher.onChanged((event) => events.push(event))

    await writeFile(path.join(projectRootPath, 'notes.md'), 'hello', 'utf-8')

    await waitFor(() => events.some((event) => event.relativePath === 'notes.md'))
    const event = events.find((candidate) => candidate.relativePath === 'notes.md')
    expect(event).toEqual({ relativePath: 'notes.md', changeType: 'added', isDirectory: false })
  })

  it('正常系: 既存ファイルを変更するとmodifiedイベントが発火する', async () => {
    await writeFile(path.join(projectRootPath, 'notes.md'), 'original', 'utf-8')
    const watcher = await createProjectWatcher(projectRootPath)
    watchers.push(watcher)
    const events: FileChangeEvent[] = []
    watcher.onChanged((event) => events.push(event))

    await writeFile(path.join(projectRootPath, 'notes.md'), 'updated', 'utf-8')

    await waitFor(() => events.some((event) => event.changeType === 'modified'))
    expect(events).toContainEqual({
      relativePath: 'notes.md',
      changeType: 'modified',
      isDirectory: false
    })
  })

  it('正常系: ファイルを削除するとdeletedイベントが発火する', async () => {
    const filePath = path.join(projectRootPath, 'notes.md')
    await writeFile(filePath, 'content', 'utf-8')
    const watcher = await createProjectWatcher(projectRootPath)
    watchers.push(watcher)
    const events: FileChangeEvent[] = []
    watcher.onChanged((event) => events.push(event))

    await unlink(filePath)

    await waitFor(() => events.some((event) => event.changeType === 'deleted'))
    expect(events).toContainEqual({
      relativePath: 'notes.md',
      changeType: 'deleted',
      isDirectory: false
    })
  })

  it('正常系: node_modules配下の変更は既定除外により通知されない', async () => {
    await mkdir(path.join(projectRootPath, 'node_modules', 'some-package'), { recursive: true })

    const watcher = await createProjectWatcher(projectRootPath)
    watchers.push(watcher)
    const events: FileChangeEvent[] = []
    watcher.onChanged((event) => events.push(event))

    await writeFile(
      path.join(projectRootPath, 'node_modules', 'some-package', 'index.js'),
      'module.exports = {}',
      'utf-8'
    )
    await new Promise((resolve) => setTimeout(resolve, 500))

    expect(events).toEqual([])
  })

  it('正常系: シンボリックリンク経由でプロジェクト外を指すファイルの変更は通知されない', async () => {
    const outsideDir = path.join(workDir, 'outside-project')
    await mkdir(outsideDir, { recursive: true })
    await writeFile(path.join(outsideDir, 'external.md'), 'external', 'utf-8')
    await symlink(outsideDir, path.join(projectRootPath, 'linked-outside'), 'dir')

    const watcher = await createProjectWatcher(projectRootPath)
    watchers.push(watcher)
    const events: FileChangeEvent[] = []
    watcher.onChanged((event) => events.push(event))

    await writeFile(path.join(outsideDir, 'external.md'), 'changed', 'utf-8')
    // 通知が来ないことを確認するため、来ないはずのイベントを待たず一定時間だけ待機する
    await new Promise((resolve) => setTimeout(resolve, 500))

    expect(events).toEqual([])
  })

  it('正常系: 監視対象を切り替えると（別インスタンスへの張替え相当）、旧監視は変更を通知しなくなる', async () => {
    const projectA = path.join(workDir, 'project-a')
    const projectB = path.join(workDir, 'project-b')
    await mkdir(projectA, { recursive: true })
    await mkdir(projectB, { recursive: true })

    const watcherA = await createProjectWatcher(projectA)
    const eventsA: FileChangeEvent[] = []
    watcherA.onChanged((event) => eventsA.push(event))

    await writeFile(path.join(projectA, 'a.md'), 'a', 'utf-8')
    await waitFor(() => eventsA.length > 0)

    // プロジェクト切替: Aの監視を閉じてBへ張り替える
    await watcherA.close()
    const watcherB = await createProjectWatcher(projectB)
    watchers.push(watcherB)
    const eventsB: FileChangeEvent[] = []
    watcherB.onChanged((event) => eventsB.push(event))

    await writeFile(path.join(projectA, 'a2.md'), 'a2', 'utf-8')
    await writeFile(path.join(projectB, 'b.md'), 'b', 'utf-8')

    await waitFor(() => eventsB.some((event) => event.relativePath === 'b.md'))
    // Aへの変更（切替後）は既に閉じた監視には届かない
    expect(eventsA.some((event) => event.relativePath === 'a2.md')).toBe(false)
  })
})
