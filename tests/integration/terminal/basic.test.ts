import { realpath, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPtyManager, type PtyManager } from '../../../src/main/terminal/pty-manager'

const PTY_EVENT_TIMEOUT_MS = 8000

function waitFor(
  predicate: () => boolean,
  timeoutMs = PTY_EVENT_TIMEOUT_MS,
  intervalMs = 20
): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const check = (): void => {
      if (predicate()) {
        resolve()
        return
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('timed out waiting for condition'))
        return
      }
      setTimeout(check, intervalMs)
    }
    check()
  })
}

describe('createPtyManager（組み込みターミナルの統合テスト）', () => {
  let workDir: string
  let manager: PtyManager

  beforeEach(async () => {
    workDir = await realpath(await mkdtemp(path.join(tmpdir(), 'resqra-pty-test-')))
    manager = createPtyManager()
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it('正常系: create()は指定したcwdを含むセッション情報を返す', () => {
    const session = manager.create(workDir)

    expect(session.sessionId).toBeTruthy()
    expect(session.cwd).toBe(workDir)

    manager.kill(session.sessionId)
  })

  it(
    '正常系: 入力したコマンド（pwd）の出力をonData経由で受信できる',
    async () => {
      const session = manager.create(workDir)
      let output = ''
      manager.onData((sessionId, data) => {
        if (sessionId === session.sessionId) {
          output += data
        }
      })

      manager.write(session.sessionId, 'pwd\r')

      await waitFor(() => output.includes(workDir))
      manager.kill(session.sessionId)
    },
    PTY_EVENT_TIMEOUT_MS + 2000
  )

  it('正常系: resize()は例外を投げずに済む', () => {
    const session = manager.create(workDir)

    expect(() => manager.resize(session.sessionId, 100, 30)).not.toThrow()

    manager.kill(session.sessionId)
  })

  it('正常系: kill()でセッションを終了すると、以後のwrite/resizeはfalseを返す', () => {
    const session = manager.create(workDir)

    const killed = manager.kill(session.sessionId)

    expect(killed).toBe(true)
    expect(manager.write(session.sessionId, 'echo test\r')).toBe(false)
    expect(manager.resize(session.sessionId, 80, 24)).toBe(false)
  })

  it(
    '正常系: プロセスが自発的に終了するとonExitが通知される',
    async () => {
      const session = manager.create(workDir)
      let exitedSessionId: string | null = null

      manager.onExit((sessionId) => {
        exitedSessionId = sessionId
      })
      manager.write(session.sessionId, 'exit\r')

      await waitFor(() => exitedSessionId === session.sessionId)
    },
    PTY_EVENT_TIMEOUT_MS + 2000
  )

  it('異常系: 存在しないsessionIdへのwrite/resize/killはfalseを返す（例外にならない）', () => {
    expect(manager.write('does-not-exist', 'x')).toBe(false)
    expect(manager.resize('does-not-exist', 80, 24)).toBe(false)
    expect(manager.kill('does-not-exist')).toBe(false)
  })
})
