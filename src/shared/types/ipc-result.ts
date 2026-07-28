export interface IpcErrorPayload {
  readonly code: string
  readonly message: string
}

export interface IpcSuccess<TData> {
  readonly ok: true
  readonly data: TData
}

export interface IpcFailure {
  readonly ok: false
  readonly error: IpcErrorPayload
}

export type IpcResult<TData> = IpcSuccess<TData> | IpcFailure
