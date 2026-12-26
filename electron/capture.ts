import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  ipcMain,
  nativeImage,
  Notification,
  screen,
  shell,
  type NativeImage,
} from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import {
  IPC_CHANNELS,
  type CaptureDonePayload,
  type EditorInitPayload,
  type EditorSavePayload,
  type OverlayInitPayload,
  type PickerSource,
  type SelectionRect,
} from '../shared/ipc.ts'
import {
  buildMacScreencaptureArgs,
  getCursorCapturePlan,
  isBitmapMostlyBlack,
  isSelectableWindow,
  parseWindowHandle,
  toPhysicalCursorPoint,
  toPhysicalRect,
} from './capture-utils.ts'
import { drawCursorOnBitmap } from './cursor-draw.ts'
import { readSettings, writeSettings } from './settings.ts'
import {
  WIN_CURSOR_CAPTURE_PS,
  WIN_PRINT_WINDOW_PS,
  WIN_SCREEN_CROP_PS,
} from './windows-scripts.ts'

const execFileAsync = promisify(execFile)

export interface CaptureDeps {
  preloadPath: string
  settingsPath: string
  loadPage: (win: BrowserWindow, htmlFile: string) => void
  getMainWindow: () => BrowserWindow | null
  onCursorChanged: (includeCursor: boolean) => void
}

export type CaptureOptions = {
  hideMainWindow?: boolean
}

export interface CaptureController {
  captureFullScreen: (options?: CaptureOptions) => Promise<void>
  startRegionCapture: (options?: CaptureOptions) => Promise<void>
  startWindowCapture: () => Promise<void>
  getIncludeCursor: () => boolean
  setIncludeCursor: (value: boolean) => boolean
}

function getSaveDir() {
  const dir = app.getPath('downloads')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

async function writeImageToClipboard(pngBuffer: Buffer) {
  await clipboard.write([
    new ClipboardItem({ 'image/png': new Blob([pngBuffer], { type: 'image/png' }) }),
  ])
}

async function getTargetDisplayScreenshot(cursorPoint: Electron.Point) {
  const targetDisplay = screen.getDisplayNearestPoint(cursorPoint)
  const { width, height } = targetDisplay.size
  const scaleFactor = targetDisplay.scaleFactor

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(width * scaleFactor),
      height: Math.round(height * scaleFactor),
    },
  })

  const targetSource =
    sources.find((s) => s.display_id === String(targetDisplay.id)) ?? sources[0]

  return { targetDisplay, image: targetSource?.thumbnail ?? null }
}

function drawCursorOnNativeImage(
  image: NativeImage,
  cursorX: number,
  cursorY: number,
  scaleFactor: number,
): NativeImage {
  const { width, height } = image.getSize()
  const bmp = image.toBitmap()
  drawCursorOnBitmap(bmp, width, height, cursorX, cursorY, scaleFactor)
  // scaleFactor를 넘기면 crop() 좌표가 이중 적용된다. (AGENTS.md 참고)
  return nativeImage.createFromBitmap(bmp, { width, height })
}

async function runPowerShellScript(script: string, args: string[]) {
  const ps1 = path.join(os.tmpdir(), `mycap-${process.pid}-${Date.now()}.ps1`)
  fs.writeFileSync(ps1, script)
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1, ...args],
      { windowsHide: true },
    )
  } finally {
    fs.rmSync(ps1, { force: true })
  }
}

// 실제 커서가 포함된 이미지를 만들어 주는 외부 명령을 실행한다. 크기가 다르거나 실패하면 null.
async function captureWithRealCursor(
  image: NativeImage,
  run: (outPath: string) => Promise<unknown>,
): Promise<NativeImage | null> {
  const tmp = path.join(os.tmpdir(), `mycap-cursor-${process.pid}.png`)
  try {
    await run(tmp)
    const real = nativeImage.createFromPath(tmp)
    const a = real.getSize()
    const b = image.getSize()
    return a.width === b.width && a.height === b.height ? real : null
  } catch (err) {
    console.error('Real cursor capture failed:', err)
    return null
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}

async function overlayCursorIfVisible(
  image: NativeImage,
  display: Electron.Display,
  cursorPoint: Electron.Point,
): Promise<NativeImage> {
  // desktopCapturer는 환경에 따라 커서를 빼므로, 두 OS 모두 실제 커서가 담긴 이미지로 교체한다.
  // 이미지를 통째로 교체하므로 커서가 이중으로 그려지지 않는다. 실패하면 Windows는 원본을 그대로 쓴다.
  const plan = getCursorCapturePlan(process.platform)

  if (plan.realCapture === 'powershell') {
    const real = await captureWithRealCursor(image, (out) =>
      runPowerShellScript(WIN_CURSOR_CAPTURE_PS, [out]),
    )
    if (real) return real
  } else if (plan.realCapture === 'screencapture') {
    // macOS: 실제 커서(색/크기 포함)를 그려 주는 screencapture -C 결과를 쓴다. 실패하면 합성 커서로 대체한다.
    const real = await captureWithRealCursor(image, (out) =>
      execFileAsync('/usr/sbin/screencapture', buildMacScreencaptureArgs(display.bounds, out)),
    )
    if (real) return real
  }

  if (plan.fallback !== 'synthetic') return image

  try {
    const physicalPoint = toPhysicalCursorPoint(cursorPoint, display.bounds, display.scaleFactor)
    if (!physicalPoint) return image

    return drawCursorOnNativeImage(image, physicalPoint.x, physicalPoint.y, display.scaleFactor)
  } catch (err) {
    console.error('Failed to overlay cursor:', err)
    return image
  }
}

const isMostlyBlack = (image: NativeImage) => isBitmapMostlyBlack(image.toBitmap())

// 검은 화면이면 PrintWindow → 화면 영역 캡처 순서로 재시도한다. 모두 실패하면 원본을 쓴다.
async function recoverBlackWindowCapture(
  image: NativeImage,
  sourceId: string,
  mode = 'capture',
): Promise<NativeImage> {
  if (process.platform !== 'win32' || !isMostlyBlack(image)) return image
  const hwnd = parseWindowHandle(sourceId)
  if (!hwnd) return image

  for (const [name, script] of [
    ['PrintWindow', WIN_PRINT_WINDOW_PS],
    ['screen crop', WIN_SCREEN_CROP_PS],
  ]) {
    const out = path.join(os.tmpdir(), `mycap-window-${process.pid}.png`)
    try {
      await runPowerShellScript(script, [hwnd, out, mode])
      const recovered = nativeImage.createFromPath(out)
      if (!recovered.isEmpty() && !isMostlyBlack(recovered)) return recovered
      console.error(`${name} capture was still black`)
    } catch (err) {
      console.error(`${name} capture failed:`, err)
    } finally {
      fs.rmSync(out, { force: true })
    }
  }
  return image
}

export function createCaptureController(deps: CaptureDeps): CaptureController {
  let includeCursor = readSettings(deps.settingsPath).includeCursor
  let overlayWindow: BrowserWindow | null = null
  let pickerWindow: BrowserWindow | null = null
  let editorWindow: BrowserWindow | null = null

  function setIncludeCursor(value: boolean): boolean {
    includeCursor = Boolean(value)
    writeSettings(deps.settingsPath, { includeCursor })
    deps.onCursorChanged(includeCursor)
    return includeCursor
  }

  function closeEditor() {
    if (editorWindow && !editorWindow.isDestroyed()) editorWindow.close()
    editorWindow = null
    ipcMain.removeHandler(IPC_CHANNELS.EDITOR_SAVE)
    ipcMain.removeAllListeners(IPC_CHANNELS.EDITOR_CLOSE)
  }

  function openEditorWindow(image: NativeImage, filePath: string) {
    closeEditor()

    const { width, height } = image.getSize()
    const maxWidth = 1000
    const maxHeight = 800
    const scale = Math.min(1, maxWidth / width, maxHeight / height)

    editorWindow = new BrowserWindow({
      width: Math.max(480, Math.round(width * scale) + 48),
      height: Math.max(360, Math.round(height * scale) + 140),
      title: '캡처 편집',
      webPreferences: {
        preload: deps.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })

    // Capture is usually triggered by a global shortcut while some other app has
    // OS focus. Windows can then show this window without giving it real
    // keyboard focus, so typed text silently goes to whatever was focused
    // before. Force focus now and again once content loads, so the text tool's
    // input reliably receives keystrokes.
    editorWindow.focus()

    editorWindow.webContents.once('did-finish-load', () => {
      const payload: EditorInitPayload = {
        dataUrl: image.toDataURL(),
        filePath,
      }
      editorWindow?.webContents.send(IPC_CHANNELS.EDITOR_INIT, payload)
      editorWindow?.focus()
    })

    deps.loadPage(editorWindow, 'editor.html')

    ipcMain.handle(IPC_CHANNELS.EDITOR_SAVE, async (_event, payload: EditorSavePayload) => {
      const base64 = payload.dataUrl.replace(/^data:image\/png;base64,/, '')
      const buffer = Buffer.from(base64, 'base64')
      fs.writeFileSync(filePath, buffer)
      await writeImageToClipboard(buffer)

      new Notification({
        title: '편집 내용 저장 완료',
        body: `클립보드에 복사됨\n${path.basename(filePath)}`,
      }).show()
    })

    ipcMain.once(IPC_CHANNELS.EDITOR_CLOSE, () => closeEditor())

    const win = editorWindow
    win.on('closed', () => {
      if (editorWindow === win) {
        editorWindow = null
        ipcMain.removeHandler(IPC_CHANNELS.EDITOR_SAVE)
        ipcMain.removeAllListeners(IPC_CHANNELS.EDITOR_CLOSE)
      }
    })
  }

  /** Saves the capture, copies it to the clipboard, and opens the annotation editor. Returns the saved file path. */
  async function finishCapture(image: NativeImage): Promise<string> {
    const pngBuffer = image.toPNG()
    await writeImageToClipboard(pngBuffer)

    const fileName = `capture-${new Date().toISOString().replace(/[:.]/g, '-')}.png`
    const filePath = path.join(getSaveDir(), fileName)
    fs.writeFileSync(filePath, pngBuffer)

    const captureDone: CaptureDonePayload = { filePath }
    deps.getMainWindow()?.webContents.send(IPC_CHANNELS.CAPTURE_DONE, captureDone)

    const notification = new Notification({
      title: '화면 캡처 완료',
      body: `클립보드에 복사됨\n${fileName}`,
    })
    notification.on('click', () => shell.showItemInFolder(filePath))
    notification.show()

    openEditorWindow(image, filePath)
    return filePath
  }

  async function hideMainWindowForCapture(shouldHide?: boolean): Promise<boolean> {
    if (!shouldHide) return false
    const win = deps.getMainWindow()
    if (!win || win.isDestroyed() || !win.isVisible()) return false
    win.hide()
    await new Promise((resolve) => setTimeout(resolve, 180))
    return true
  }

  function restoreMainWindow() {
    const win = deps.getMainWindow()
    if (!win || win.isDestroyed()) return
    win.show()
    win.focus()
  }

  async function captureFullScreen(options?: CaptureOptions) {
    const hidMain = await hideMainWindowForCapture(options?.hideMainWindow)
    const cursorPoint = screen.getCursorScreenPoint()
    const { targetDisplay, image } = await getTargetDisplayScreenshot(cursorPoint)
    if (!image) {
      if (hidMain) restoreMainWindow()
      new Notification({ title: '캡처 실패', body: '캡처할 화면을 찾지 못했습니다.' }).show()
      return
    }
    let finalImage = image
    if (includeCursor) {
      finalImage = await overlayCursorIfVisible(image, targetDisplay, cursorPoint)
    }
    await finishCapture(finalImage)
  }

  function closeOverlay() {
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.close()
    overlayWindow = null
    ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_COMPLETE)
    ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_CANCEL)
  }

  async function startRegionCapture(options?: CaptureOptions) {
    if (overlayWindow) return

    const hidMain = await hideMainWindowForCapture(options?.hideMainWindow)
    const cursorPoint = screen.getCursorScreenPoint()
    const { targetDisplay, image } = await getTargetDisplayScreenshot(cursorPoint)
    if (!image) {
      if (hidMain) restoreMainWindow()
      new Notification({ title: '캡처 실패', body: '캡처할 화면을 찾지 못했습니다.' }).show()
      return
    }

    let baseImage = image
    if (includeCursor) {
      baseImage = await overlayCursorIfVisible(image, targetDisplay, cursorPoint)
    }

    const { bounds, scaleFactor } = targetDisplay
    let completed = false
    let restored = false
    const restoreIfNeeded = () => {
      if (hidMain && !completed && !restored) {
        restored = true
        restoreMainWindow()
      }
    }

    overlayWindow = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      webPreferences: {
        preload: deps.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    overlayWindow.setAlwaysOnTop(true, 'screen-saver')
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    overlayWindow.focus()

    const dataUrl = baseImage.toDataURL()

    overlayWindow.webContents.once('did-finish-load', () => {
      const payload: OverlayInitPayload = {
        dataUrl,
        width: bounds.width,
        height: bounds.height,
      }
      overlayWindow?.webContents.send(IPC_CHANNELS.OVERLAY_INIT, payload)
    })

    deps.loadPage(overlayWindow, 'overlay.html')

    ipcMain.once(IPC_CHANNELS.OVERLAY_COMPLETE, async (_event, rect: SelectionRect) => {
      if (rect.width >= 4 && rect.height >= 4) completed = true
      closeOverlay()
      if (!completed) {
        restoreIfNeeded()
        return
      }

      const cropped = baseImage.crop(toPhysicalRect(rect, scaleFactor))
      await finishCapture(cropped)
    })

    ipcMain.once(IPC_CHANNELS.OVERLAY_CANCEL, () => {
      closeOverlay()
      restoreIfNeeded()
    })

    const win = overlayWindow
    win.on('closed', () => {
      if (overlayWindow === win) {
        overlayWindow = null
        ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_COMPLETE)
        ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_CANCEL)
      }
      restoreIfNeeded()
    })
  }

  function closePicker() {
    if (pickerWindow && !pickerWindow.isDestroyed()) pickerWindow.close()
    pickerWindow = null
    ipcMain.removeAllListeners(IPC_CHANNELS.PICKER_SELECT)
    ipcMain.removeAllListeners(IPC_CHANNELS.PICKER_CANCEL)
  }

  async function startWindowCapture() {
    if (pickerWindow) return

    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 320, height: 200 },
    })

    const candidates = sources
      .filter((s) => isSelectableWindow(s.name))
      .map((s) => ({ id: s.id, name: s.name, thumbnail: s.thumbnail }))

    // 작업 관리자처럼 미리보기가 검게 나오는 창은 선택 창을 띄우기 전에 보정한다.
    // (보정 중 해당 창이 잠깐 앞으로 나올 수 있어 순서대로 하나씩 처리한다)
    for (const c of candidates) {
      if (process.platform !== 'win32' || !isMostlyBlack(c.thumbnail)) continue
      const fixed = await recoverBlackWindowCapture(c.thumbnail, c.id, 'preview')
      if (fixed !== c.thumbnail) c.thumbnail = fixed.resize({ width: 320, quality: 'good' })
    }

    if (candidates.length === 0) {
      new Notification({ title: '캡처할 창 없음', body: '열려 있는 다른 창을 찾지 못했습니다.' }).show()
      return
    }

    pickerWindow = new BrowserWindow({
      width: 640,
      height: 480,
      title: '창 선택',
      webPreferences: {
        preload: deps.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    pickerWindow.focus()

    pickerWindow.webContents.once('did-finish-load', () => {
      const payload: PickerSource[] = candidates.map((s) => ({
        id: s.id,
        name: s.name,
        thumbnailDataUrl: s.thumbnail.toDataURL(),
      }))
      pickerWindow?.webContents.send(IPC_CHANNELS.PICKER_INIT, payload)
    })

    deps.loadPage(pickerWindow, 'picker.html')

    ipcMain.once(IPC_CHANNELS.PICKER_SELECT, async (_event, sourceId: string) => {
      closePicker()

      const fullSources = await desktopCapturer.getSources({
        types: ['window'],
        thumbnailSize: { width: 2560, height: 1600 },
      })
      const selected = fullSources.find((s) => s.id === sourceId)
      if (!selected) {
        new Notification({ title: '캡처 실패', body: '선택한 창을 다시 찾지 못했습니다.' }).show()
        return
      }
      await finishCapture(await recoverBlackWindowCapture(selected.thumbnail, sourceId))
    })

    ipcMain.once(IPC_CHANNELS.PICKER_CANCEL, () => closePicker())

    const win = pickerWindow
    win.on('closed', () => {
      if (pickerWindow === win) {
        pickerWindow = null
        ipcMain.removeAllListeners(IPC_CHANNELS.PICKER_SELECT)
        ipcMain.removeAllListeners(IPC_CHANNELS.PICKER_CANCEL)
      }
    })
  }

  return {
    captureFullScreen,
    startRegionCapture,
    startWindowCapture,
    getIncludeCursor: () => includeCursor,
    setIncludeCursor,
  }
}
