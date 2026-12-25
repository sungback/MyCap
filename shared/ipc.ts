// 메인·프리로드·렌더러가 공유하는 IPC 단일 계약(채널 상수 및 페이로드/API 타입).

export const IPC_CHANNELS = {
  CAPTURE_TRIGGER: 'capture:trigger',
  CAPTURE_TRIGGER_REGION: 'capture:triggerRegion',
  CAPTURE_TRIGGER_WINDOW: 'capture:triggerWindow',
  CAPTURE_GET_INCLUDE_CURSOR: 'capture:getIncludeCursor',
  CAPTURE_SET_INCLUDE_CURSOR: 'capture:setIncludeCursor',
  CAPTURE_CURSOR_CHANGED: 'capture:cursorChanged',
  CAPTURE_DONE: 'capture:done',
  APP_GET_OPEN_AT_LOGIN: 'app:getOpenAtLogin',
  APP_SET_OPEN_AT_LOGIN: 'app:setOpenAtLogin',
  OVERLAY_INIT: 'overlay:init',
  OVERLAY_COMPLETE: 'overlay:complete',
  OVERLAY_CANCEL: 'overlay:cancel',
  PICKER_INIT: 'picker:init',
  PICKER_SELECT: 'picker:select',
  PICKER_CANCEL: 'picker:cancel',
  EDITOR_INIT: 'editor:init',
  EDITOR_SAVE: 'editor:save',
  EDITOR_CLOSE: 'editor:close',
  UPDATE_GET_INFO: 'update:getInfo',
  UPDATE_CHECK: 'update:check',
  UPDATE_START_DOWNLOAD: 'update:startDownload',
  UPDATE_RESTART: 'update:restart',
  UPDATE_OPEN_DOWNLOAD_PAGE: 'update:openDownloadPage',
  UPDATE_STATUS: 'update:status',
} as const

export type SelectionRect = { x: number; y: number; width: number; height: number }
export type CaptureDonePayload = { filePath: string }
export type OverlayInitPayload = { dataUrl: string; width: number; height: number }
export type PickerSource = { id: string; name: string; thumbnailDataUrl: string }
export type EditorInitPayload = { dataUrl: string; filePath: string }
export type EditorSavePayload = { dataUrl: string }

export type UpdateStatus = {
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error'
  version?: string
  percent?: number
  message?: string
}

export type UpdateInfo = {
  version: string
  isPortable: boolean
  canAutoLaunch: boolean
  platform: string
}

export interface CaptureApi {
  triggerCapture: () => Promise<void>
  triggerRegionCapture: () => Promise<void>
  triggerWindowCapture: () => Promise<void>
  getIncludeCursor: () => Promise<boolean>
  setIncludeCursor: (value: boolean) => Promise<boolean>
  getOpenAtLogin: () => Promise<boolean>
  setOpenAtLogin: (value: boolean) => Promise<boolean>
  onCursorChanged: (callback: (includeCursor: boolean) => void) => () => void
  onCaptureDone: (callback: (payload: CaptureDonePayload) => void) => () => void
}

export interface OverlayApi {
  onInit: (callback: (payload: OverlayInitPayload) => void) => () => void
  completeSelection: (rect: SelectionRect) => void
  cancel: () => void
}

export interface PickerApi {
  onInit: (callback: (sources: PickerSource[]) => void) => () => void
  select: (id: string) => void
  cancel: () => void
}

export interface EditorApi {
  onInit: (callback: (payload: EditorInitPayload) => void) => () => void
  save: (dataUrl: string) => Promise<void>
  close: () => void
}

export interface UpdateApi {
  getInfo: () => Promise<UpdateInfo>
  checkForUpdates: () => Promise<void>
  startDownload: () => Promise<void>
  restartAndInstall: () => Promise<void>
  openDownloadPage: () => Promise<void>
  onStatusChange: (callback: (status: UpdateStatus) => void) => () => void
}
