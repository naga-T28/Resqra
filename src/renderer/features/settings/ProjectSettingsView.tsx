import { useCallback, useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface ProjectSettingsViewProps {
  readonly rootPath: string
}

/**
 * requirements.md 18.2節・25.2節・26.1節のプロジェクト設定UI。保護パス（AI読み書き禁止）と
 * 除外パス（検索・AIコンテキスト・履歴保存の対象から除く、TASK-070）を別セクションで扱う。
 */
export function ProjectSettingsView(props: ProjectSettingsViewProps): JSX.Element {
  const [protectedPaths, setProtectedPaths] = useState<string[]>([])
  const [newPattern, setNewPattern] = useState('')
  const [excludedPaths, setExcludedPaths] = useState<string[]>([])
  const [newExcludedPattern, setNewExcludedPattern] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const result = await window.resqra.project.getConfig({ rootPath: props.rootPath })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setProtectedPaths([...result.data.protectedPaths])
    setExcludedPaths([...result.data.excludedPaths])
  }, [props.rootPath])

  useEffect(() => {
    void reload()
  }, [reload])

  async function save(nextProtectedPaths: string[]): Promise<void> {
    const result = await window.resqra.project.updateProtectedPaths({
      rootPath: props.rootPath,
      protectedPaths: nextProtectedPaths
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setProtectedPaths([...result.data.protectedPaths])
  }

  async function handleAdd(): Promise<void> {
    const pattern = newPattern.trim()
    if (!pattern) {
      return
    }
    await save([...protectedPaths, pattern])
    setNewPattern('')
  }

  async function handleRemove(pattern: string): Promise<void> {
    await save(protectedPaths.filter((existing) => existing !== pattern))
  }

  async function saveExcluded(nextExcludedPaths: string[]): Promise<void> {
    const result = await window.resqra.project.updateExcludedPaths({
      rootPath: props.rootPath,
      excludedPaths: nextExcludedPaths
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setErrorMessage(null)
    setExcludedPaths([...result.data.excludedPaths])
  }

  async function handleAddExcluded(): Promise<void> {
    const pattern = newExcludedPattern.trim()
    if (!pattern) {
      return
    }
    await saveExcluded([...excludedPaths, pattern])
    setNewExcludedPattern('')
  }

  async function handleRemoveExcluded(pattern: string): Promise<void> {
    await saveExcluded(excludedPaths.filter((existing) => existing !== pattern))
  }

  return (
    <div data-testid="project-settings-view">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <ul>
        {protectedPaths.map((pattern) => (
          <li key={pattern} data-testid="protected-path-item">
            <span>{pattern}</span>
            <button type="button" onClick={() => void handleRemove(pattern)}>
              削除
            </button>
          </li>
        ))}
      </ul>
      <label>
        保護パスパターン
        <input value={newPattern} onChange={(event) => setNewPattern(event.target.value)} />
      </label>
      <button type="button" onClick={() => void handleAdd()}>
        追加
      </button>
      <ul>
        {excludedPaths.map((pattern) => (
          <li key={pattern} data-testid="excluded-path-item">
            <span>{pattern}</span>
            <button type="button" onClick={() => void handleRemoveExcluded(pattern)}>
              削除
            </button>
          </li>
        ))}
      </ul>
      <label>
        除外パスパターン
        <input
          value={newExcludedPattern}
          onChange={(event) => setNewExcludedPattern(event.target.value)}
        />
      </label>
      <button type="button" onClick={() => void handleAddExcluded()}>
        追加
      </button>
    </div>
  )
}
