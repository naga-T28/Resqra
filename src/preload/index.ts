import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { IpcResult } from '../shared/types/ipc-result'
import { APP_PING_CHANNEL } from '../shared/ipc-contract/channels/app.channel'
import type { AppPingRequest, AppPingResponse } from '../shared/ipc-contract/channels/app'
import {
  PROJECT_REGISTER_CHANNEL,
  PROJECT_SELECT_ROOT_FOLDER_CHANNEL,
  PROJECT_LIST_CHANNEL,
  PROJECT_DELETE_CHANNEL,
  PROJECT_SWITCH_CHANNEL,
  PROJECT_SWITCHED_EVENT_CHANNEL,
  PROJECT_GET_CONFIG_CHANNEL,
  PROJECT_UPDATE_PROTECTED_PATHS_CHANNEL,
  PROJECT_UPDATE_EXCLUDED_PATHS_CHANNEL,
  PROJECT_INIT_FROM_TEMPLATE_CHANNEL
} from '../shared/ipc-contract/channels/project.channel'
import type {
  RegisterProjectRequest,
  RegisterProjectResponse,
  SelectProjectRootFolderResponse,
  ListProjectsResponse,
  DeleteProjectRequest,
  DeleteProjectResponse,
  SwitchProjectRequest,
  SwitchProjectResponse,
  ProjectSwitchedEvent,
  GetProjectConfigRequest,
  GetProjectConfigResponse,
  UpdateProtectedPathsRequest,
  UpdateProtectedPathsResponse,
  UpdateExcludedPathsRequest,
  UpdateExcludedPathsResponse,
  InitProjectFromTemplateRequest,
  InitProjectFromTemplateResponse
} from '../shared/ipc-contract/channels/project'
import {
  FS_LIST_DIRECTORY_CHANNEL,
  FS_CREATE_ENTRY_CHANNEL,
  FS_RENAME_ENTRY_CHANNEL,
  FS_DUPLICATE_ENTRY_CHANNEL,
  FS_DELETE_ENTRY_CHANNEL,
  FS_REVEAL_IN_FILE_MANAGER_CHANNEL,
  FS_CHANGED_EVENT_CHANNEL,
  FS_READ_FILE_CHANNEL,
  FS_WRITE_FILE_CHANNEL,
  FS_ADD_FAVORITE_CHANNEL,
  FS_REMOVE_FAVORITE_CHANNEL,
  FS_LIST_FAVORITES_CHANNEL,
  FS_ENSURE_DAILY_NOTE_CHANNEL
} from '../shared/ipc-contract/channels/fs.channel'
import type {
  ListDirectoryRequest,
  ListDirectoryResponse,
  CreateEntryRequest,
  CreateEntryResponse,
  RenameEntryRequest,
  RenameEntryResponse,
  DuplicateEntryRequest,
  DuplicateEntryResponse,
  DeleteEntryRequest,
  DeleteEntryResponse,
  RevealInFileManagerRequest,
  RevealInFileManagerResponse,
  FileChangedEvent,
  ReadFileRequest,
  ReadFileResponse,
  WriteFileRequest,
  WriteFileResponse,
  AddFavoriteRequest,
  AddFavoriteResponse,
  RemoveFavoriteRequest,
  RemoveFavoriteResponse,
  ListFavoritesRequest,
  ListFavoritesResponse,
  EnsureDailyNoteRequest,
  EnsureDailyNoteResponse
} from '../shared/ipc-contract/channels/fs'
import {
  TERMINAL_CREATE_CHANNEL,
  TERMINAL_WRITE_CHANNEL,
  TERMINAL_RESIZE_CHANNEL,
  TERMINAL_KILL_CHANNEL,
  TERMINAL_OPEN_EXTERNAL_CHANNEL,
  TERMINAL_DATA_EVENT_CHANNEL,
  TERMINAL_EXIT_EVENT_CHANNEL
} from '../shared/ipc-contract/channels/terminal.channel'
import type {
  CreateTerminalRequest,
  CreateTerminalResponse,
  WriteTerminalRequest,
  WriteTerminalResponse,
  ResizeTerminalRequest,
  ResizeTerminalResponse,
  KillTerminalRequest,
  KillTerminalResponse,
  OpenExternalTerminalRequest,
  OpenExternalTerminalResponse,
  TerminalDataEvent,
  TerminalExitEvent
} from '../shared/ipc-contract/channels/terminal'
import {
  SETTINGS_GET_CHANNEL,
  SETTINGS_UPDATE_CHANNEL
} from '../shared/ipc-contract/channels/settings.channel'
import type {
  GetGlobalSettingsResponse,
  UpdateGlobalSettingsRequest,
  UpdateGlobalSettingsResponse
} from '../shared/ipc-contract/channels/settings'
import {
  TASK_LIST_CHANNEL,
  TASK_SUGGEST_ID_CHANNEL,
  TASK_CREATE_CHANNEL,
  TASK_GET_START_CONTEXT_CHANNEL,
  TASK_START_CHANNEL,
  TASK_COMPLETE_CHANNEL,
  TASK_GET_DASHBOARD_SUMMARY_CHANNEL,
  TASK_GET_MONTHLY_SUMMARY_CHANNEL
} from '../shared/ipc-contract/channels/task.channel'
import type {
  ListTasksRequest,
  ListTasksResponse,
  SuggestTaskIdRequest,
  SuggestTaskIdResponse,
  CreateTaskRequest,
  CreateTaskResponse,
  GetTaskStartContextRequest,
  GetTaskStartContextResponse,
  StartTaskRequest,
  StartTaskResponse,
  CompleteTaskRequest,
  CompleteTaskResponse,
  GetDashboardSummaryRequest,
  GetDashboardSummaryResponse,
  GetMonthlySummaryRequest,
  GetMonthlySummaryResponse
} from '../shared/ipc-contract/channels/task'
import {
  CHECKPOINT_PREVIEW_CHANGES_CHANNEL,
  CHECKPOINT_CREATE_CHANNEL,
  CHECKPOINT_LIST_CHANNEL,
  CHECKPOINT_GET_DETAIL_CHANNEL,
  CHECKPOINT_READ_FILE_CHANNEL
} from '../shared/ipc-contract/channels/checkpoint.channel'
import type {
  PreviewCheckpointChangesRequest,
  PreviewCheckpointChangesResponse,
  CreateCheckpointRequest,
  CreateCheckpointResponse,
  ListCheckpointsRequest,
  ListCheckpointsResponse,
  GetCheckpointDetailRequest,
  GetCheckpointDetailResponse,
  ReadCheckpointFileRequest,
  ReadCheckpointFileResponse
} from '../shared/ipc-contract/channels/checkpoint'
import {
  RESTORE_PREVIEW_CHANNEL,
  RESTORE_APPLY_SINGLE_FILE_CHANNEL,
  RESTORE_LIST_INCOMPLETE_CHANNEL,
  RESTORE_ROLLBACK_INCOMPLETE_CHANNEL,
  RESTORE_RETRY_INCOMPLETE_CHANNEL
} from '../shared/ipc-contract/channels/restore.channel'
import type {
  RestorePreviewRequest,
  RestorePreviewResponse,
  RestoreApplySingleFileRequest,
  RestoreApplySingleFileResponse,
  RestoreListIncompleteRequest,
  RestoreListIncompleteResponse,
  RestoreRollbackIncompleteRequest,
  RestoreRollbackIncompleteResponse,
  RestoreRetryIncompleteRequest,
  RestoreRetryIncompleteResponse
} from '../shared/ipc-contract/channels/restore'
import {
  AGENT_CHECK_CONTEXT_PATH_CHANNEL,
  AGENT_APPLY_APPROVED_PATCHES_CHANNEL,
  AGENT_PREVIEW_PATCH_DIFF_CHANNEL,
  AGENT_START_SESSION_CHANNEL,
  AGENT_SEND_MESSAGE_CHANNEL,
  AGENT_CANCEL_SESSION_CHANNEL,
  AGENT_OUTPUT_EVENT_CHANNEL
} from '../shared/ipc-contract/channels/agent.channel'
import type {
  CheckContextPathRequest,
  CheckContextPathResponse,
  ApplyApprovedPatchesRequest,
  ApplyApprovedPatchesResponse,
  PreviewPatchDiffRequest,
  PreviewPatchDiffResponse,
  StartAgentSessionRequest,
  StartAgentSessionResponse,
  SendAgentMessageRequest,
  SendAgentMessageResponse,
  CancelAgentSessionRequest,
  CancelAgentSessionResponse,
  AgentOutputEventWithHandle
} from '../shared/ipc-contract/channels/agent'
import { SEARCH_QUERY_CHANNEL } from '../shared/ipc-contract/channels/search.channel'
import type {
  SearchQueryRequest,
  SearchQueryResponse
} from '../shared/ipc-contract/channels/search'

// Preloadは`sandbox: true`で動くため、Node/Electron組み込み以外のnode_modules
// （zodを使うスキーマ定義側）を実行時に読み込まない。型情報のみをimport typeで参照する。
function invokeIpc<TRequest, TResponse>(
  channel: string,
  input: TRequest
): Promise<IpcResult<TResponse>> {
  return ipcRenderer.invoke(channel, input) as Promise<IpcResult<TResponse>>
}

const resqraApi = {
  app: {
    ping: (input: AppPingRequest): Promise<IpcResult<AppPingResponse>> =>
      invokeIpc(APP_PING_CHANNEL, input)
  },
  project: {
    register: (input: RegisterProjectRequest): Promise<IpcResult<RegisterProjectResponse>> =>
      invokeIpc(PROJECT_REGISTER_CHANNEL, input),
    selectRootFolder: (): Promise<IpcResult<SelectProjectRootFolderResponse>> =>
      invokeIpc(PROJECT_SELECT_ROOT_FOLDER_CHANNEL, {}),
    list: (): Promise<IpcResult<ListProjectsResponse>> => invokeIpc(PROJECT_LIST_CHANNEL, {}),
    delete: (input: DeleteProjectRequest): Promise<IpcResult<DeleteProjectResponse>> =>
      invokeIpc(PROJECT_DELETE_CHANNEL, input),
    switch: (input: SwitchProjectRequest): Promise<IpcResult<SwitchProjectResponse>> =>
      invokeIpc(PROJECT_SWITCH_CHANNEL, input),
    onSwitched: (callback: (event: ProjectSwitchedEvent) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, payload: ProjectSwitchedEvent): void =>
        callback(payload)
      ipcRenderer.on(PROJECT_SWITCHED_EVENT_CHANNEL, listener)
      return () => ipcRenderer.removeListener(PROJECT_SWITCHED_EVENT_CHANNEL, listener)
    },
    getConfig: (input: GetProjectConfigRequest): Promise<IpcResult<GetProjectConfigResponse>> =>
      invokeIpc(PROJECT_GET_CONFIG_CHANNEL, input),
    updateProtectedPaths: (
      input: UpdateProtectedPathsRequest
    ): Promise<IpcResult<UpdateProtectedPathsResponse>> =>
      invokeIpc(PROJECT_UPDATE_PROTECTED_PATHS_CHANNEL, input),
    updateExcludedPaths: (
      input: UpdateExcludedPathsRequest
    ): Promise<IpcResult<UpdateExcludedPathsResponse>> =>
      invokeIpc(PROJECT_UPDATE_EXCLUDED_PATHS_CHANNEL, input),
    initFromTemplate: (
      input: InitProjectFromTemplateRequest
    ): Promise<IpcResult<InitProjectFromTemplateResponse>> =>
      invokeIpc(PROJECT_INIT_FROM_TEMPLATE_CHANNEL, input)
  },
  fs: {
    listDirectory: (input: ListDirectoryRequest): Promise<IpcResult<ListDirectoryResponse>> =>
      invokeIpc(FS_LIST_DIRECTORY_CHANNEL, input),
    createEntry: (input: CreateEntryRequest): Promise<IpcResult<CreateEntryResponse>> =>
      invokeIpc(FS_CREATE_ENTRY_CHANNEL, input),
    renameEntry: (input: RenameEntryRequest): Promise<IpcResult<RenameEntryResponse>> =>
      invokeIpc(FS_RENAME_ENTRY_CHANNEL, input),
    duplicateEntry: (input: DuplicateEntryRequest): Promise<IpcResult<DuplicateEntryResponse>> =>
      invokeIpc(FS_DUPLICATE_ENTRY_CHANNEL, input),
    deleteEntry: (input: DeleteEntryRequest): Promise<IpcResult<DeleteEntryResponse>> =>
      invokeIpc(FS_DELETE_ENTRY_CHANNEL, input),
    revealInFileManager: (
      input: RevealInFileManagerRequest
    ): Promise<IpcResult<RevealInFileManagerResponse>> =>
      invokeIpc(FS_REVEAL_IN_FILE_MANAGER_CHANNEL, input),
    onChanged: (callback: (event: FileChangedEvent) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, payload: FileChangedEvent): void =>
        callback(payload)
      ipcRenderer.on(FS_CHANGED_EVENT_CHANNEL, listener)
      return () => ipcRenderer.removeListener(FS_CHANGED_EVENT_CHANNEL, listener)
    },
    readFile: (input: ReadFileRequest): Promise<IpcResult<ReadFileResponse>> =>
      invokeIpc(FS_READ_FILE_CHANNEL, input),
    writeFile: (input: WriteFileRequest): Promise<IpcResult<WriteFileResponse>> =>
      invokeIpc(FS_WRITE_FILE_CHANNEL, input),
    addFavorite: (input: AddFavoriteRequest): Promise<IpcResult<AddFavoriteResponse>> =>
      invokeIpc(FS_ADD_FAVORITE_CHANNEL, input),
    removeFavorite: (input: RemoveFavoriteRequest): Promise<IpcResult<RemoveFavoriteResponse>> =>
      invokeIpc(FS_REMOVE_FAVORITE_CHANNEL, input),
    listFavorites: (input: ListFavoritesRequest): Promise<IpcResult<ListFavoritesResponse>> =>
      invokeIpc(FS_LIST_FAVORITES_CHANNEL, input),
    ensureDailyNote: (input: EnsureDailyNoteRequest): Promise<IpcResult<EnsureDailyNoteResponse>> =>
      invokeIpc(FS_ENSURE_DAILY_NOTE_CHANNEL, input)
  },
  terminal: {
    create: (input: CreateTerminalRequest): Promise<IpcResult<CreateTerminalResponse>> =>
      invokeIpc(TERMINAL_CREATE_CHANNEL, input),
    write: (input: WriteTerminalRequest): Promise<IpcResult<WriteTerminalResponse>> =>
      invokeIpc(TERMINAL_WRITE_CHANNEL, input),
    resize: (input: ResizeTerminalRequest): Promise<IpcResult<ResizeTerminalResponse>> =>
      invokeIpc(TERMINAL_RESIZE_CHANNEL, input),
    kill: (input: KillTerminalRequest): Promise<IpcResult<KillTerminalResponse>> =>
      invokeIpc(TERMINAL_KILL_CHANNEL, input),
    openExternal: (
      input: OpenExternalTerminalRequest
    ): Promise<IpcResult<OpenExternalTerminalResponse>> =>
      invokeIpc(TERMINAL_OPEN_EXTERNAL_CHANNEL, input),
    onData: (callback: (event: TerminalDataEvent) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, payload: TerminalDataEvent): void =>
        callback(payload)
      ipcRenderer.on(TERMINAL_DATA_EVENT_CHANNEL, listener)
      return () => ipcRenderer.removeListener(TERMINAL_DATA_EVENT_CHANNEL, listener)
    },
    onExit: (callback: (event: TerminalExitEvent) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, payload: TerminalExitEvent): void =>
        callback(payload)
      ipcRenderer.on(TERMINAL_EXIT_EVENT_CHANNEL, listener)
      return () => ipcRenderer.removeListener(TERMINAL_EXIT_EVENT_CHANNEL, listener)
    }
  },
  settings: {
    get: (): Promise<IpcResult<GetGlobalSettingsResponse>> => invokeIpc(SETTINGS_GET_CHANNEL, {}),
    update: (
      input: UpdateGlobalSettingsRequest
    ): Promise<IpcResult<UpdateGlobalSettingsResponse>> => invokeIpc(SETTINGS_UPDATE_CHANNEL, input)
  },
  task: {
    list: (input: ListTasksRequest): Promise<IpcResult<ListTasksResponse>> =>
      invokeIpc(TASK_LIST_CHANNEL, input),
    suggestId: (input: SuggestTaskIdRequest): Promise<IpcResult<SuggestTaskIdResponse>> =>
      invokeIpc(TASK_SUGGEST_ID_CHANNEL, input),
    create: (input: CreateTaskRequest): Promise<IpcResult<CreateTaskResponse>> =>
      invokeIpc(TASK_CREATE_CHANNEL, input),
    getStartContext: (
      input: GetTaskStartContextRequest
    ): Promise<IpcResult<GetTaskStartContextResponse>> =>
      invokeIpc(TASK_GET_START_CONTEXT_CHANNEL, input),
    start: (input: StartTaskRequest): Promise<IpcResult<StartTaskResponse>> =>
      invokeIpc(TASK_START_CHANNEL, input),
    complete: (input: CompleteTaskRequest): Promise<IpcResult<CompleteTaskResponse>> =>
      invokeIpc(TASK_COMPLETE_CHANNEL, input),
    getDashboardSummary: (
      input: GetDashboardSummaryRequest
    ): Promise<IpcResult<GetDashboardSummaryResponse>> =>
      invokeIpc(TASK_GET_DASHBOARD_SUMMARY_CHANNEL, input),
    getMonthlySummary: (
      input: GetMonthlySummaryRequest
    ): Promise<IpcResult<GetMonthlySummaryResponse>> =>
      invokeIpc(TASK_GET_MONTHLY_SUMMARY_CHANNEL, input)
  },
  checkpoint: {
    previewChanges: (
      input: PreviewCheckpointChangesRequest
    ): Promise<IpcResult<PreviewCheckpointChangesResponse>> =>
      invokeIpc(CHECKPOINT_PREVIEW_CHANGES_CHANNEL, input),
    create: (input: CreateCheckpointRequest): Promise<IpcResult<CreateCheckpointResponse>> =>
      invokeIpc(CHECKPOINT_CREATE_CHANNEL, input),
    list: (input: ListCheckpointsRequest): Promise<IpcResult<ListCheckpointsResponse>> =>
      invokeIpc(CHECKPOINT_LIST_CHANNEL, input),
    getDetail: (
      input: GetCheckpointDetailRequest
    ): Promise<IpcResult<GetCheckpointDetailResponse>> =>
      invokeIpc(CHECKPOINT_GET_DETAIL_CHANNEL, input),
    readFile: (input: ReadCheckpointFileRequest): Promise<IpcResult<ReadCheckpointFileResponse>> =>
      invokeIpc(CHECKPOINT_READ_FILE_CHANNEL, input)
  },
  restore: {
    preview: (input: RestorePreviewRequest): Promise<IpcResult<RestorePreviewResponse>> =>
      invokeIpc(RESTORE_PREVIEW_CHANNEL, input),
    applySingleFile: (
      input: RestoreApplySingleFileRequest
    ): Promise<IpcResult<RestoreApplySingleFileResponse>> =>
      invokeIpc(RESTORE_APPLY_SINGLE_FILE_CHANNEL, input),
    listIncomplete: (
      input: RestoreListIncompleteRequest
    ): Promise<IpcResult<RestoreListIncompleteResponse>> =>
      invokeIpc(RESTORE_LIST_INCOMPLETE_CHANNEL, input),
    rollbackIncomplete: (
      input: RestoreRollbackIncompleteRequest
    ): Promise<IpcResult<RestoreRollbackIncompleteResponse>> =>
      invokeIpc(RESTORE_ROLLBACK_INCOMPLETE_CHANNEL, input),
    retryIncomplete: (
      input: RestoreRetryIncompleteRequest
    ): Promise<IpcResult<RestoreRetryIncompleteResponse>> =>
      invokeIpc(RESTORE_RETRY_INCOMPLETE_CHANNEL, input)
  },
  agent: {
    checkContextPath: (
      input: CheckContextPathRequest
    ): Promise<IpcResult<CheckContextPathResponse>> =>
      invokeIpc(AGENT_CHECK_CONTEXT_PATH_CHANNEL, input),
    applyApprovedPatches: (
      input: ApplyApprovedPatchesRequest
    ): Promise<IpcResult<ApplyApprovedPatchesResponse>> =>
      invokeIpc(AGENT_APPLY_APPROVED_PATCHES_CHANNEL, input),
    previewPatchDiff: (
      input: PreviewPatchDiffRequest
    ): Promise<IpcResult<PreviewPatchDiffResponse>> =>
      invokeIpc(AGENT_PREVIEW_PATCH_DIFF_CHANNEL, input),
    startSession: (
      input: StartAgentSessionRequest
    ): Promise<IpcResult<StartAgentSessionResponse>> =>
      invokeIpc(AGENT_START_SESSION_CHANNEL, input),
    sendMessage: (input: SendAgentMessageRequest): Promise<IpcResult<SendAgentMessageResponse>> =>
      invokeIpc(AGENT_SEND_MESSAGE_CHANNEL, input),
    cancelSession: (
      input: CancelAgentSessionRequest
    ): Promise<IpcResult<CancelAgentSessionResponse>> =>
      invokeIpc(AGENT_CANCEL_SESSION_CHANNEL, input),
    onOutput: (callback: (event: AgentOutputEventWithHandle) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, payload: AgentOutputEventWithHandle): void =>
        callback(payload)
      ipcRenderer.on(AGENT_OUTPUT_EVENT_CHANNEL, listener)
      return () => ipcRenderer.removeListener(AGENT_OUTPUT_EVENT_CHANNEL, listener)
    }
  },
  search: {
    query: (input: SearchQueryRequest): Promise<IpcResult<SearchQueryResponse>> =>
      invokeIpc(SEARCH_QUERY_CHANNEL, input)
  }
}

export type ResqraApi = typeof resqraApi

contextBridge.exposeInMainWorld('resqra', resqraApi)
