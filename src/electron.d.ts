import type { CaptureApi, EditorApi, OverlayApi, PickerApi, UpdateApi } from '../shared/ipc.ts'

declare global {
  interface Window {
    captureApi?: CaptureApi
    overlayApi?: OverlayApi
    pickerApi?: PickerApi
    editorApi?: EditorApi
    updateApi?: UpdateApi
  }
}
