import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC_CHANNELS,
  type CaptureApi,
  type CaptureDonePayload,
  type EditorApi,
  type EditorInitPayload,
  type OverlayApi,
  type OverlayInitPayload,
  type PickerApi,
  type PickerSource,
  type SelectionRect,
  type UpdateApi,
  type UpdateStatus,
} from '../shared/ipc.ts'

const captureApi: CaptureApi = {
  triggerCapture: () => ipcRenderer.invoke(IPC_CHANNELS.CAPTURE_TRIGGER),
  triggerRegionCapture: () => ipcRenderer.invoke(IPC_CHANNELS.CAPTURE_TRIGGER_REGION),
  triggerWindowCapture: () => ipcRenderer.invoke(IPC_CHANNELS.CAPTURE_TRIGGER_WINDOW),
  getIncludeCursor: () => ipcRenderer.invoke(IPC_CHANNELS.CAPTURE_GET_INCLUDE_CURSOR),
  setIncludeCursor: (value: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.CAPTURE_SET_INCLUDE_CURSOR, value),
  getOpenAtLogin: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_OPEN_AT_LOGIN),
  setOpenAtLogin: (value: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_SET_OPEN_AT_LOGIN, value),
  onCursorChanged: (callback: (includeCursor: boolean) => void) => {
    const listener = (_event: unknown, val: boolean) => callback(val)
    ipcRenderer.on(IPC_CHANNELS.CAPTURE_CURSOR_CHANGED, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.CAPTURE_CURSOR_CHANGED, listener)
  },
  onCaptureDone: (callback: (payload: CaptureDonePayload) => void) => {
    const listener = (_event: unknown, payload: CaptureDonePayload) => callback(payload)
    ipcRenderer.on(IPC_CHANNELS.CAPTURE_DONE, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.CAPTURE_DONE, listener)
  },
}

const overlayApi: OverlayApi = {
  onInit: (callback: (payload: OverlayInitPayload) => void) => {
    const listener = (_event: unknown, payload: OverlayInitPayload) => callback(payload)
    ipcRenderer.on(IPC_CHANNELS.OVERLAY_INIT, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.OVERLAY_INIT, listener)
  },
  completeSelection: (rect: SelectionRect) => ipcRenderer.send(IPC_CHANNELS.OVERLAY_COMPLETE, rect),
  cancel: () => ipcRenderer.send(IPC_CHANNELS.OVERLAY_CANCEL),
}

const pickerApi: PickerApi = {
  onInit: (callback: (sources: PickerSource[]) => void) => {
    const listener = (_event: unknown, sources: PickerSource[]) => callback(sources)
    ipcRenderer.on(IPC_CHANNELS.PICKER_INIT, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.PICKER_INIT, listener)
  },
  select: (id: string) => ipcRenderer.send(IPC_CHANNELS.PICKER_SELECT, id),
  cancel: () => ipcRenderer.send(IPC_CHANNELS.PICKER_CANCEL),
}

const editorApi: EditorApi = {
  onInit: (callback: (payload: EditorInitPayload) => void) => {
    const listener = (_event: unknown, payload: EditorInitPayload) => callback(payload)
    ipcRenderer.on(IPC_CHANNELS.EDITOR_INIT, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.EDITOR_INIT, listener)
  },
  save: (dataUrl: string) => ipcRenderer.invoke(IPC_CHANNELS.EDITOR_SAVE, { dataUrl }),
  close: () => ipcRenderer.send(IPC_CHANNELS.EDITOR_CLOSE),
}

const updateApi: UpdateApi = {
  getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_GET_INFO),
  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_CHECK),
  startDownload: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_START_DOWNLOAD),
  restartAndInstall: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_RESTART),
  openDownloadPage: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_OPEN_DOWNLOAD_PAGE),
  onStatusChange: (callback: (status: UpdateStatus) => void) => {
    const listener = (_event: unknown, status: UpdateStatus) => callback(status)
    ipcRenderer.on(IPC_CHANNELS.UPDATE_STATUS, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.UPDATE_STATUS, listener)
  },
}

contextBridge.exposeInMainWorld('captureApi', captureApi)
contextBridge.exposeInMainWorld('overlayApi', overlayApi)
contextBridge.exposeInMainWorld('pickerApi', pickerApi)
contextBridge.exposeInMainWorld('editorApi', editorApi)
contextBridge.exposeInMainWorld('updateApi', updateApi)
