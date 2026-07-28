import { useState, type JSX } from 'react'
import { RegisterProjectDialog } from './RegisterProjectDialog'
import { ProjectList } from './ProjectList'

/**
 * requirements.md 1.4節・6.1〜6.3節の登録・一覧・切替を、実際に操作できる
 * ひとまとまりの画面として構成する（TASK-011）。登録完了後は`ProjectList`を
 * 再マウントして一覧を再取得する。
 */
export function ProjectPanel(): JSX.Element {
  const [listVersion, setListVersion] = useState(0)

  return (
    <div data-testid="project-panel">
      <RegisterProjectDialog onRegistered={() => setListVersion((version) => version + 1)} />
      <ProjectList key={listVersion} />
    </div>
  )
}
