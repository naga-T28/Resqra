import type { JSX } from 'react'

export interface ExternalChangeDialogProps {
  readonly relativePath: string
  readonly onReload: () => void
  readonly onKeep: () => void
}

/**
 * requirements.md 8.5節の外部変更競合ダイアログ（TASK-058）。未保存の変更がある状態で
 * 開いているファイルが外部変更された場合に、「外部の変更を反映（再読込）」か
 * 「現在の編集内容を保持（上書きしない）」かの二択のみを提供する。行単位のマージ・
 * 差分表示は対象外（今回行わないこと節）。
 */
export function ExternalChangeDialog(props: ExternalChangeDialogProps): JSX.Element {
  return (
    <div data-testid="external-change-dialog" role="alertdialog">
      <p>{props.relativePath} が外部で変更されました。未保存の編集内容があります。</p>
      <button type="button" onClick={props.onReload}>
        外部の変更を反映
      </button>
      <button type="button" onClick={props.onKeep}>
        現在の編集内容を保持
      </button>
    </div>
  )
}
