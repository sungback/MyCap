import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  desktopCapturer,
  screen,
  clipboard,
  nativeImage,
  ClipboardItem,
  ipcMain,
  Notification,
  shell,
  type NativeImage,
} from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import crypto from 'node:crypto'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { autoUpdater } from 'electron-updater'
import {
  WIN_CURSOR_CAPTURE_PS,
  WIN_PRINT_WINDOW_PS,
  WIN_SCREEN_CROP_PS,
} from './windows-scripts.ts'
import { drawCursorOnBitmap } from './cursor-draw.ts'
import { readSettings, writeSettings } from './settings.ts'
import { pickMacZip } from './update-utils.ts'
import {
  getCursorCapturePlan,
  isBitmapMostlyBlack,
  isSelectableWindow,
  parseWindowHandle,
  toPhysicalCursorPoint,
  toPhysicalRect,
} from './capture-utils.ts'
import {
  IPC_CHANNELS,
  type CaptureDonePayload,
  type EditorInitPayload,
  type EditorSavePayload,
  type OverlayInitPayload,
  type PickerSource,
  type SelectionRect,
  type UpdateInfo,
  type UpdateStatus,
} from '../shared/ipc.ts'

const execFileAsync = promisify(execFile)
let isQuitting = false

const isPortable = Boolean(
  process.env.PORTABLE_EXECUTABLE_DIR || process.env.PORTABLE_EXECUTABLE_FILE,
)

// 로그인 시 자동 실행으로 켜진 경우 창 없이 트레이로만 시작한다.
// (포터블/개발 모드는 실행 파일 경로가 일정하지 않아 등록하지 않는다)
// Windows는 조회 시에도 등록할 때와 같은 args가 필요하다.
const LOGIN_ITEM_ARGS = { args: ['--hidden'] }
const canAutoLaunch = app.isPackaged && !isPortable
const startHidden =
  process.argv.includes('--hidden') ||
  (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin)

let isManualUpdateCheck = false
let availableUpdateVersion: string | null = null
let availableZipUrl: string | null = null
let availableZipSha512: string | null = null
let stagedMacApp: string | null = null

function broadcastUpdateStatus(status: UpdateStatus) {
  mainWindow?.webContents.send(IPC_CHANNELS.UPDATE_STATUS, status)
}

function setupAutoUpdater() {
  if (VITE_DEV_SERVER_URL || !app.isPackaged) {
    return
  }

  autoUpdater.logger = console

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdateStatus({ state: 'checking' })
  })

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false

  if (isPortable) {
    autoUpdater.on('update-available', (info) => {
      broadcastUpdateStatus({
        state: 'available',
        version: info.version,
      })
      const notification = new Notification({
        title: '새 버전 출시 안내 (포터블)',
        body: `새 버전(v${info.version})이 있습니다.\n클릭하여 최신 버전을 다운로드하세요.`,
      })
      notification.on('click', () => {
        shell.openExternal('https://github.com/sungback/MyCap/releases/latest')
      })
      notification.show()
    })
  } else {
    autoUpdater.on('update-available', (info) => {
      availableUpdateVersion = info.version
      const zip = pickMacZip(info.files, info.version)
      availableZipUrl = zip.url
      availableZipSha512 = zip.sha512

      broadcastUpdateStatus({
        state: 'available',
        version: info.version,
      })
      const notification = new Notification({
        title: '새 버전 출시 안내',
        body: `새 버전(v${info.version})이 있습니다.\n앱에서 [업데이트 다운로드]를 클릭하여 업데이트를 진행하세요.`,
      })
      notification.on('click', () => {
        mainWindow?.show()
        mainWindow?.focus()
      })
      notification.show()
    })

    autoUpdater.on('download-progress', (progress) => {
      broadcastUpdateStatus({
        state: 'downloading',
        percent: Math.round(progress.percent),
      })
    })

    autoUpdater.on('update-downloaded', (info) => {
      broadcastUpdateStatus({
        state: 'downloaded',
        version: info.version,
      })
      const notification = new Notification({
        title: '새 업데이트 다운로드 완료',
        body: `v${info.version} 다운로드가 완료되었습니다.\n재설치를 진행하여 최신 버전을 적용하세요.`,
      })
      notification.on('click', () => {
        isQuitting = true
        autoUpdater.quitAndInstall(true, true)
      })
      notification.show()
    })
  }

  autoUpdater.on('update-not-available', () => {
    broadcastUpdateStatus({
      state: 'up-to-date',
      version: app.getVersion(),
    })
    if (isManualUpdateCheck) {
      new Notification({
        title: '최신 버전',
        body: '현재 최신 버전을 사용 중입니다.',
      }).show()
    }
  })

  autoUpdater.on('error', (err) => {
    console.error('Update error:', err)
    broadcastUpdateStatus({
      state: 'error',
      message: '업데이트 중 문제가 발생했습니다. 수동 다운로드를 이용할 수 있습니다.',
    })
    if (isManualUpdateCheck) {
      new Notification({
        title: '업데이트 오류',
        body: '업데이트 중 문제가 발생했습니다. 수동 다운로드를 이용해 주세요.',
      }).show()
    }
  })

  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((err) => {
      console.error('Background update check failed:', err)
    })
  }, 3000)
}

function checkForUpdates(isManual = false) {
  if (VITE_DEV_SERVER_URL || !app.isPackaged) {
    broadcastUpdateStatus({
      state: 'up-to-date',
      version: app.getVersion(),
      message: '개발 모드에서는 최신 버전으로 처리됩니다.',
    })
    if (isManual) {
      new Notification({
        title: '업데이트 확인',
        body: '개발 모드에서는 업데이트를 확인할 수 없습니다.',
      }).show()
    }
    return
  }

  isManualUpdateCheck = isManual
  broadcastUpdateStatus({ state: 'checking' })
  autoUpdater.checkForUpdates().catch((err) => {
    console.error('Manual update check failed:', err)
    broadcastUpdateStatus({ state: 'error', message: err.message })
    if (isManual) {
      new Notification({
        title: '업데이트 확인 실패',
        body: '업데이트 확인 중 오류가 발생했습니다.',
      }).show()
    }
  })
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.APP_ROOT = path.join(__dirname, '..')
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')
const APP_ICON_PATH = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public', 'icon.png')
  : path.join(RENDERER_DIST, 'icon.png')

let mainWindow: BrowserWindow | null = null
let overlayWindow: BrowserWindow | null = null
let pickerWindow: BrowserWindow | null = null
let editorWindow: BrowserWindow | null = null
let tray: Tray | null = null

// Prevent a second instance: without this, launching the app twice registers
// duplicate (and conflicting) global shortcuts across two separate processes,
// so capture and the editor window behave unpredictably depending on which
// instance's hotkey registration Windows honors.
if (!app.requestSingleInstanceLock()) {
  app.quit()
}

app.on('second-instance', () => {
  mainWindow?.show()
  mainWindow?.focus()
})

const FULL_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+S'
const REGION_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+A'
const WINDOW_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+W'

function loadPage(win: BrowserWindow, htmlFile: string) {
  if (VITE_DEV_SERVER_URL) {
    win.loadURL(new URL(htmlFile, VITE_DEV_SERVER_URL).toString())
  } else {
    win.loadFile(path.join(RENDERER_DIST, htmlFile))
  }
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

/** Saves the capture, copies it to the clipboard, and opens the annotation editor. Returns the saved file path. */
async function finishCapture(image: NativeImage): Promise<string> {
  const pngBuffer = image.toPNG()
  await writeImageToClipboard(pngBuffer)

  const fileName = `capture-${new Date().toISOString().replace(/[:.]/g, '-')}.png`
  const filePath = path.join(getSaveDir(), fileName)
  fs.writeFileSync(filePath, pngBuffer)

  const captureDone: CaptureDonePayload = { filePath }
  mainWindow?.webContents.send(IPC_CHANNELS.CAPTURE_DONE, captureDone)

  const notification = new Notification({
    title: '화면 캡처 완료',
    body: `클립보드에 복사됨\n${fileName}`,
  })
  notification.on('click', () => shell.showItemInFolder(filePath))
  notification.show()

  openEditorWindow(image, filePath)
  return filePath
}

async function getPrimaryDisplayScreenshot() {
  const primaryDisplay = screen.getPrimaryDisplay()
  const { width, height } = primaryDisplay.size
  const scaleFactor = primaryDisplay.scaleFactor

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(width * scaleFactor),
      height: Math.round(height * scaleFactor),
    },
  })

  const primarySource =
    sources.find((s) => s.display_id === String(primaryDisplay.id)) ?? sources[0]

  return { primaryDisplay, image: primarySource?.thumbnail ?? null }
}

const settingsPath = path.join(app.getPath('userData'), 'settings.json')

function setIncludeCursor(value: boolean) {
  includeCursor = value
  writeSettings(settingsPath, { includeCursor })
}

let includeCursor = readSettings(settingsPath).includeCursor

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
      execFileAsync('/usr/sbin/screencapture', ['-C', '-x', out]),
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

async function captureFullScreen() {
  const cursorPoint = screen.getCursorScreenPoint()
  const { primaryDisplay, image } = await getPrimaryDisplayScreenshot()
  if (!image) {
    new Notification({ title: '캡처 실패', body: '캡처할 화면을 찾지 못했습니다.' }).show()
    return
  }
  let finalImage = image
  if (includeCursor) {
    finalImage = await overlayCursorIfVisible(image, primaryDisplay, cursorPoint)
  }
  await finishCapture(finalImage)
}

function closeOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.close()
  overlayWindow = null
  ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_COMPLETE)
  ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_CANCEL)
}

async function startRegionCapture() {
  if (overlayWindow) return

  const cursorPoint = screen.getCursorScreenPoint()
  const { primaryDisplay, image } = await getPrimaryDisplayScreenshot()
  if (!image) {
    new Notification({ title: '캡처 실패', body: '캡처할 화면을 찾지 못했습니다.' }).show()
    return
  }

  let baseImage = image
  if (includeCursor) {
    baseImage = await overlayCursorIfVisible(image, primaryDisplay, cursorPoint)
  }

  const { bounds, scaleFactor } = primaryDisplay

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
      preload: path.join(__dirname, 'preload.mjs'),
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

  loadPage(overlayWindow, 'overlay.html')

  ipcMain.once(IPC_CHANNELS.OVERLAY_COMPLETE, async (_event, rect: SelectionRect) => {
    closeOverlay()
    if (rect.width < 4 || rect.height < 4) return

    const cropped = baseImage.crop(toPhysicalRect(rect, scaleFactor))
    await finishCapture(cropped)
  })

  ipcMain.once(IPC_CHANNELS.OVERLAY_CANCEL, () => closeOverlay())

  const win = overlayWindow
  win.on('closed', () => {
    if (overlayWindow === win) {
      overlayWindow = null
      ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_COMPLETE)
      ipcMain.removeAllListeners(IPC_CHANNELS.OVERLAY_CANCEL)
    }
  })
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
      preload: path.join(__dirname, 'preload.mjs'),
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

  loadPage(pickerWindow, 'picker.html')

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
      preload: path.join(__dirname, 'preload.mjs'),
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

  loadPage(editorWindow, 'editor.html')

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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 580,
    show: !startHidden,
    resizable: false,
    autoHideMenuBar: true,
    icon: APP_ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
    },
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  loadPage(mainWindow, 'index.html')
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: '전체화면 캡처', click: () => captureFullScreen() },
    { label: '영역 선택 캡처', click: () => startRegionCapture() },
    { label: '창 캡처', click: () => startWindowCapture() },
    { type: 'separator' },
    {
      label: '마우스 커서 포함',
      type: 'checkbox',
      checked: includeCursor,
      click: (menuItem) => {
        setIncludeCursor(menuItem.checked)
        updateTrayMenu()
        mainWindow?.webContents.send(IPC_CHANNELS.CAPTURE_CURSOR_CHANGED, includeCursor)
      },
    },
    { type: 'separator' },
    { label: '업데이트 확인', click: () => checkForUpdates(true) },
    { label: '창 열기', click: () => mainWindow?.show() },
    { type: 'separator' },
    {
      label: '종료',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])
}

function updateTrayMenu() {
  if (!tray) return
  tray.setContextMenu(buildTrayMenu())
}

function createTray() {
  // macOS: 메뉴 막대 색에 맞춰 자동으로 흑백 처리되는 템플릿 이미지(trayTemplate@2x.png 자동 선택)를 쓴다.
  const icon =
    process.platform === 'darwin'
      ? nativeImage.createFromPath(path.join(path.dirname(APP_ICON_PATH), 'trayTemplate.png'))
      : nativeImage.createFromPath(APP_ICON_PATH).resize({ width: 32, height: 32 })
  if (process.platform === 'darwin') icon.setTemplateImage(true)
  tray = new Tray(icon)
  tray.setToolTip('화면 캡쳐 앱')
  updateTrayMenu()
  tray.on('click', () => mainWindow?.show())
}

ipcMain.handle(IPC_CHANNELS.CAPTURE_TRIGGER, () => captureFullScreen())
ipcMain.handle(IPC_CHANNELS.CAPTURE_TRIGGER_REGION, () => startRegionCapture())
ipcMain.handle(IPC_CHANNELS.CAPTURE_TRIGGER_WINDOW, () => startWindowCapture())
ipcMain.handle(IPC_CHANNELS.CAPTURE_GET_INCLUDE_CURSOR, () => includeCursor)
ipcMain.handle(
  IPC_CHANNELS.APP_GET_OPEN_AT_LOGIN,
  () => canAutoLaunch && app.getLoginItemSettings(LOGIN_ITEM_ARGS).openAtLogin,
)
ipcMain.handle(IPC_CHANNELS.APP_SET_OPEN_AT_LOGIN, (_event, value: boolean) => {
  if (!canAutoLaunch) return false
  app.setLoginItemSettings({ openAtLogin: Boolean(value), ...LOGIN_ITEM_ARGS })
  return app.getLoginItemSettings(LOGIN_ITEM_ARGS).openAtLogin
})
ipcMain.handle(IPC_CHANNELS.CAPTURE_SET_INCLUDE_CURSOR, (_event, value: boolean) => {
  setIncludeCursor(Boolean(value))
  updateTrayMenu()
  mainWindow?.webContents.send(IPC_CHANNELS.CAPTURE_CURSOR_CHANGED, includeCursor)
  return includeCursor
})

async function downloadFile(url: string, destPath: string): Promise<void> {
  const response = await fetch(url)
  if (!response.ok || !response.body) {
    throw new Error(`다운로드 실패 (HTTP ${response.status})`)
  }

  const totalBytes = Number(response.headers.get('content-length')) || 0
  let receivedBytes = 0

  const source = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream)
  let lastReportedPercent = -1
  source.on('data', (chunk: Buffer) => {
    receivedBytes += chunk.length
    if (totalBytes <= 0) return
    const percent = Math.min(100, Math.round((receivedBytes / totalBytes) * 100))
    if (percent !== lastReportedPercent) {
      lastReportedPercent = percent
      broadcastUpdateStatus({ state: 'downloading', percent })
    }
  })

  // pipeline: backpressure 처리 + 양쪽 스트림 오류를 reject로 전달
  await pipeline(source, fs.createWriteStream(destPath))
}

// macOS: zip을 받아 검증/압축 해제만 해 두고, 적용은 앱 종료 후 스크립트가 수행한다.
// (미서명 빌드라 Squirrel.Mac(ShipIt)을 쓸 수 없다)
async function stageMacUpdate(url: string, sha512: string | null): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mycap-update-'))
  try {
    const zipPath = path.join(dir, 'update.zip')
    await downloadFile(url, zipPath)

    if (sha512) {
      const actual = crypto.createHash('sha512').update(fs.readFileSync(zipPath)).digest('base64')
      if (actual !== sha512) throw new Error('다운로드 파일 해시가 일치하지 않습니다.')
    }

    const outDir = path.join(dir, 'out')
    await execFileAsync('/usr/bin/ditto', ['-x', '-k', zipPath, outDir])
    const appName = fs.readdirSync(outDir).find((n) => n.endsWith('.app'))
    if (!appName) throw new Error('압축 파일에서 앱을 찾을 수 없습니다.')
    return path.join(outDir, appName)
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true }) // 불완전한 파일 제거
    throw err
  }
}

function applyMacUpdate(): boolean {
  const target = path.resolve(app.getPath('exe'), '../../..')
  if (!stagedMacApp || !fs.existsSync(stagedMacApp) || !target.endsWith('.app')) return false
  try {
    fs.accessSync(path.dirname(target), fs.constants.W_OK)
  } catch {
    return false
  }

  // 앱이 종료될 때까지 기다린 뒤 교체하고 다시 실행한다. 복사 실패 시 기존 앱을 그대로 실행한다.
  const script =
    'while kill -0 "$1" 2>/dev/null; do sleep 0.5; done; ' +
    'ditto "$2" "$3.new" && rm -rf "$3" && mv "$3.new" "$3"; open "$3"'
  spawn('/bin/sh', ['-c', script, 'sh', String(process.pid), stagedMacApp, target], {
    detached: true,
    stdio: 'ignore',
  }).unref()
  isQuitting = true
  app.quit()
  return true
}

ipcMain.handle(
  IPC_CHANNELS.UPDATE_GET_INFO,
  (): UpdateInfo => ({
    version: app.getVersion(),
    isPortable,
    canAutoLaunch,
    platform: process.platform,
  }),
)
ipcMain.handle(IPC_CHANNELS.UPDATE_CHECK, () => checkForUpdates(true))
ipcMain.handle(IPC_CHANNELS.UPDATE_START_DOWNLOAD, async () => {
  broadcastUpdateStatus({ state: 'downloading', percent: 0 })

  if (process.platform === 'darwin') {
    try {
      const version = availableUpdateVersion || app.getVersion()
      const url = availableZipUrl || pickMacZip(undefined, version).url

      stagedMacApp = await stageMacUpdate(url, availableZipSha512)

      broadcastUpdateStatus({
        state: 'downloaded',
        version,
      })

      const notification = new Notification({
        title: '업데이트 다운로드 완료',
        body: `v${version} 다운로드가 완료되었습니다.\n클릭하면 앱을 재시작하며 최신 버전이 적용됩니다.`,
      })
      notification.on('click', () => {
        applyMacUpdate()
      })
      notification.show()
    } catch (err: unknown) {
      console.error('macOS update download failed:', err)
      broadcastUpdateStatus({
        state: 'error',
        message: '업데이트 다운로드 중 오류가 발생했습니다. 수동 다운로드를 이용해 주세요.',
      })
    }
    return
  }

  try {
    await autoUpdater.downloadUpdate()
  } catch (err: unknown) {
    console.error('Download update failed:', err)
    broadcastUpdateStatus({
      state: 'error',
      message: '다운로드 중 문제가 발생했습니다. 수동 다운로드를 이용할 수 있습니다.',
    })
  }
})
ipcMain.handle(IPC_CHANNELS.UPDATE_RESTART, async () => {
  if (process.platform === 'darwin') {
    if (!applyMacUpdate()) {
      // /Applications 쓰기 권한이 없는 등 자동 교체가 불가능한 경우
      shell.openExternal('https://github.com/sungback/MyCap/releases/latest')
    }
    return
  }
  isQuitting = true
  autoUpdater.quitAndInstall(true, true)
})
ipcMain.handle(IPC_CHANNELS.UPDATE_OPEN_DOWNLOAD_PAGE, () => {
  shell.openExternal('https://github.com/sungback/MyCap/releases/latest')
})

app.whenReady().then(() => {
  createWindow()
  createTray()
  setupAutoUpdater()

  globalShortcut.register(FULL_CAPTURE_SHORTCUT, () => {
    captureFullScreen()
  })
  globalShortcut.register(REGION_CAPTURE_SHORTCUT, () => {
    startRegionCapture()
  })
  globalShortcut.register(WINDOW_CAPTURE_SHORTCUT, () => {
    startWindowCapture()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else mainWindow?.show()
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // keep running in tray instead of quitting
  }
})
