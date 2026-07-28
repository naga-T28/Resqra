import { useState, type JSX } from 'react'
import { PROJECT_TEMPLATES, type ProjectTemplate } from '../../../shared/types/project-templates'
import type { ResqraApi } from '../../../preload'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface InitProjectWizardProps {
  readonly rootPath: string
}

type WizardStep = 'select' | 'preview' | 'done'

/**
 * requirements.md 7.3節の初期化テンプレート選択・プレビュー・承認フロー。
 * `PROJECT_TEMPLATES`（Main/Renderer共有の静的データ）でプレビューを表示し、
 * 「承認して作成」を押すまでは`project:init-from-template` IPCを一切呼ばない
 * （承認前は未生成であることを担保する）。
 */
export function InitProjectWizard(props: InitProjectWizardProps): JSX.Element {
  const [step, setStep] = useState<WizardStep>('select')
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplate | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [createdRelativePaths, setCreatedRelativePaths] = useState<readonly string[]>([])

  function handleSelect(template: ProjectTemplate): void {
    setSelectedTemplate(template)
    setErrorMessage(null)
    setStep('preview')
  }

  function handleCancel(): void {
    setSelectedTemplate(null)
    setStep('select')
  }

  async function handleApprove(): Promise<void> {
    if (!selectedTemplate) {
      return
    }
    const result = await window.resqra.project.initFromTemplate({
      rootPath: props.rootPath,
      templateId: selectedTemplate.id
    })
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setCreatedRelativePaths(result.data.createdRelativePaths)
    setStep('done')
  }

  return (
    <div data-testid="init-project-wizard">
      {errorMessage && <p role="alert">{errorMessage}</p>}

      {step === 'select' && (
        <ul data-testid="init-project-template-list">
          {PROJECT_TEMPLATES.map((template) => (
            <li key={template.id}>
              <button type="button" onClick={() => handleSelect(template)}>
                {template.name}
              </button>
              <p>{template.description}</p>
            </li>
          ))}
        </ul>
      )}

      {step === 'preview' && selectedTemplate && (
        <div data-testid="init-project-preview">
          <p>{selectedTemplate.name}</p>
          <ul>
            {selectedTemplate.entries.map((entry) => (
              <li key={entry.relativePath} data-testid="init-project-preview-entry">
                {entry.relativePath}
                {entry.type === 'directory' ? '/' : ''}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void handleApprove()}>
            承認して作成
          </button>
          <button type="button" onClick={handleCancel}>
            戻る
          </button>
        </div>
      )}

      {step === 'done' && (
        <div data-testid="init-project-done">
          <p>作成しました</p>
          <ul>
            {createdRelativePaths.map((relativePath) => (
              <li key={relativePath}>{relativePath}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
