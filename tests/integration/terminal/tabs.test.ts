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

describe('createPtyManager（複数タブ相当の複数セッション統合テスト）', () => {
  let workDir: string
  let manager: PtyManager

  beforeEach(async () => {
    workDir = await realpath(await mkdtemp(path.join(tmpdir(), 'resqra-pty-tabs-test-')))
    manager = createPtyManager()
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  it(
    '正常系: 複数タブ相当の複数セッションが、それぞれ独立して入出力できる',
    async () => {
      const sessionA = manager.create(workDir)
      const sessionB = manager.create(workDir)
      expect(sessionA.sessionId).not.toBe(sessionB.sessionId)

      let outputA = ''
      let outputB = ''
      manager.onData((sessionId, data) => {
        if (sessionId === sessionA.sessionId) outputA += data
        if (sessionId === sessionB.sessionId) outputB += data
      })

      manager.write(sessionA.sessionId, 'echo from-session-a\r')
      manager.write(sessionB.sessionId, 'echo from-session-b\r')

      await waitFor(() => outputA.includes('from-session-a'))
      await waitFor(() => outputB.includes('from-session-b'))

      expect(outputA).not.toContain('from-session-b')
      expect(outputB).not.toContain('from-session-a')

      manager.kill(sessionA.sessionId)
      manager.kill(sessionB.sessionId)
    },
    PTY_EVENT_TIMEOUT_MS + 2000
  )

  it('正常系: 1つのタブ（セッション）を停止しても、他のタブのセッションは影響を受けない', () => {
    const sessionA = manager.create(workDir)
    const sessionB = manager.create(workDir)

    const killed = manager.kill(sessionA.sessionId)

    expect(killed).toBe(true)
    expect(manager.write(sessionA.sessionId, 'echo test\r')).toBe(false)
    expect(manager.write(sessionB.sessionId, 'echo test\r')).toBe(true)

    manager.kill(sessionB.sessionId)
  })

  it('異常系: 存在しないタブ（セッション）IDに対する操作はfalseを返し、他セッションに影響しない', () => {
    const session = manager.create(workDir)

    expect(manager.write('does-not-exist-tab', 'x')).toBe(false)
    expect(manager.resize('does-not-exist-tab', 80, 24)).toBe(false)
    expect(manager.kill('does-not-exist-tab')).toBe(false)
    expect(manager.write(session.sessionId, 'echo still-alive\r')).toBe(true)

    manager.kill(session.sessionId)
  })
})
