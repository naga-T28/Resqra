// design.md 5.5節のエラーコード一覧に、IPC基盤自体が生成する2件
// （INVALID_PAYLOAD: スキーマ不一致、INTERNAL_ERROR: ハンドラ内の未捕捉例外）を加えたもの。
export const IPC_ERROR_CODES = [
  'INVALID_PAYLOAD',
  'INTERNAL_ERROR',
  'AGENT_NOT_INSTALLED',
  'AGENT_UNAUTHENTICATED',
  'AGENT_EXEC_FAILED',
  'OUTSIDE_PROJECT',
  'NETWORK_UNAVAILABLE',
  'CONTEXT_TOO_LARGE',
  'FILE_CONFLICT',
  'TIMEOUT',
  'PROTECTED_PATH'
] as const

export type IpcErrorCode = (typeof IPC_ERROR_CODES)[number]

/**
 * IPCハンドラ内で意図的にエラーを返したい場合にthrowする。
 * registerIpcHandlerがcatchし、型付きIpcFailureへ変換する。
 */
export class IpcHandlerError extends Error {
  readonly code: IpcErrorCode

  constructor(code: IpcErrorCode, message: string) {
    super(message)
    this.name = 'IpcHandlerError'
    this.code = code
  }
}
