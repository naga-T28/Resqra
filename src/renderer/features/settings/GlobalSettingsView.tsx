import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import {
  THEME_VALUES,
  LOG_LEVEL_VALUES,
  type GlobalSettingsPayload,
  type ThemeSetting,
  type LogLevelSetting
} from '../../../shared/ipc-contract/channels/settings'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

/**
 * requirements.md 25.1節のグローバル設定画面（テーマ・言語・フォント・文字サイズ・
 * 自動保存・既定エージェント・ターミナルシェル・ログレベル）。
 * テーマは変更した瞬間に`document.documentElement`の`data-theme`属性へ反映し、
 * 保存を待たずにUIへ反映されることを示す（受け入れ基準）。
 */
export function GlobalSettingsView(): JSX.Element {
  const [settings, setSettings] = useState<GlobalSettingsPayload | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      const result = await window.resqra.settings.get()
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setSettings(result.data)
      document.documentElement.setAttribute('data-theme', result.data.theme)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  function updateField<K extends keyof GlobalSettingsPayload>(
    key: K,
    value: GlobalSettingsPayload[K]
  ): void {
    setSettings((previous) => {
      if (!previous) return previous
      const next = { ...previous, [key]: value }
      if (key === 'theme') {
        document.documentElement.setAttribute('data-theme', value as ThemeSetting)
      }
      return next
    })
  }

  async function handleSave(): Promise<void> {
    if (!settings) return
    const result = await window.resqra.settings.update(settings)
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setSettings(result.data)
    setErrorMessage(null)
    setSavedMessage('保存しました')
  }

  if (errorMessage && !settings) {
    return <p role="alert">{errorMessage}</p>
  }
  if (!settings) {
    return <p>読み込み中...</p>
  }

  return (
    <div data-testid="global-settings-view">
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {savedMessage && <p data-testid="global-settings-saved-message">{savedMessage}</p>}

      <label>
        テーマ
        <select
          data-testid="global-settings-theme"
          value={settings.theme}
          onChange={(event) => updateField('theme', event.target.value as ThemeSetting)}
        >
          {THEME_VALUES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>

      <label>
        言語
        <input
          data-testid="global-settings-language"
          type="text"
          value={settings.language}
          onChange={(event) => updateField('language', event.target.value)}
        />
      </label>

      <label>
        フォント
        <input
          data-testid="global-settings-font-family"
          type="text"
          value={settings.fontFamily}
          onChange={(event) => updateField('fontFamily', event.target.value)}
        />
      </label>

      <label>
        文字サイズ
        <input
          data-testid="global-settings-font-size"
          type="number"
          value={settings.fontSize}
          onChange={(event) => updateField('fontSize', Number(event.target.value))}
        />
      </label>

      <label>
        自動保存
        <input
          data-testid="global-settings-auto-save"
          type="checkbox"
          checked={settings.autoSave}
          onChange={(event) => updateField('autoSave', event.target.checked)}
        />
      </label>

      <label>
        既定エージェント
        <input
          data-testid="global-settings-default-agent"
          type="text"
          value={settings.defaultAgent}
          onChange={(event) => updateField('defaultAgent', event.target.value)}
        />
      </label>

      <label>
        ターミナルシェル
        <input
          data-testid="global-settings-terminal-shell"
          type="text"
          value={settings.terminalShell}
          onChange={(event) => updateField('terminalShell', event.target.value)}
        />
      </label>

      <label>
        ログレベル
        <select
          data-testid="global-settings-log-level"
          value={settings.logLevel}
          onChange={(event) => updateField('logLevel', event.target.value as LogLevelSetting)}
        >
          {LOG_LEVEL_VALUES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>

      <button type="button" onClick={() => void handleSave()}>
        保存
      </button>
    </div>
  )
}
