import { useEffect, useState, type JSX } from 'react'
import type { ResqraApi } from '../../../preload'
import type { IncompleteRestoreOperationPayload } from '../../../shared/ipc-contract/channels/restore'

declare global {
  interface Window {
    resqra: ResqraApi
  }
}

export interface RestoreRecoveryDialogProps {
  readonly rootPath: string
}

/**
 * requirements.md 15.6節・design.md 7.7節の起動時未完了ジャーナル検出UI（TASK-063）。
 * 対象プロジェクトの未完了復元操作（`preparing`/`ready`/`applying`/`rolling_back`）を
 * 一覧表示し、既定選択肢の「ロールバック」、または全オブジェクトのハッシュ検証に
 * 成功している場合のみ選択可能な「再試行」を選ばせる。未完了操作が存在しない場合は
 * 何も描画しない（受け入れ基準4）。
 */
export function RestoreRecoveryDialog(props: RestoreRecoveryDialogProps): JSX.Element | null {
  const [operations, setOperations] = useState<readonly IncompleteRestoreOperationPayload[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [processingOperationId, setProcessingOperationId] = useState<string | null>(null)
  const [resolvedMessage, setResolvedMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(): Promise<void> {
      const result = await window.resqra.restore.listIncomplete({ rootPath: props.rootPath })
      if (cancelled) return
      if (!result.ok) {
        setErrorMessage(result.error.message)
        return
      }
      setOperations(result.data.operations)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [props.rootPath])

  async function handleRollback(operationId: string): Promise<void> {
    setProcessingOperationId(operationId)
    setErrorMessage(null)
    const result = await window.resqra.restore.rollbackIncomplete({
      rootPath: props.rootPath,
      operationId
    })
    setProcessingOperationId(null)
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setResolvedMessage(`操作 ${operationId} をロールバックしました`)
    setOperations((previous) =>
      previous.filter((operation) => operation.operationId !== operationId)
    )
  }

  async function handleRetry(operationId: string): Promise<void> {
    setProcessingOperationId(operationId)
    setErrorMessage(null)
    const result = await window.resqra.restore.retryIncomplete({
      rootPath: props.rootPath,
      operationId
    })
    setProcessingOperationId(null)
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    setResolvedMessage(`操作 ${operationId} を再試行しました（結果: ${result.data.status}）`)
    setOperations((previous) =>
      previous.filter((operation) => operation.operationId !== operationId)
    )
  }

  if (operations.length === 0) {
    return null
  }

  return (
    <div data-testid="restore-recovery-overlay">
      <p role="alert">未完了の復元操作が検出されました。対応を選択してください。</p>
      {errorMessage && (
        <p role="alert" data-testid="restore-recovery-error">
          {errorMessage}
        </p>
      )}
      {resolvedMessage && <p data-testid="restore-recovery-resolved">{resolvedMessage}</p>}
      <ul data-testid="restore-recovery-list">
        {operations.map((operation) => (
          <li key={operation.operationId} data-testid="restore-recovery-entry">
            <p data-testid="restore-recovery-entry-paths">
              {operation.targetRelativePaths.join(', ')}
            </p>
            <p data-testid="restore-recovery-entry-status">状態: {operation.status}</p>
            <button
              type="button"
              data-testid="restore-recovery-rollback"
              disabled={processingOperationId === operation.operationId}
              onClick={() => void handleRollback(operation.operationId)}
            >
              ロールバック
            </button>
            <button
              type="button"
              data-testid="restore-recovery-retry"
              disabled={
                processingOperationId === operation.operationId ||
                operation.integrityStatus !== 'valid'
              }
              onClick={() => void handleRetry(operation.operationId)}
            >
              再試行
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
