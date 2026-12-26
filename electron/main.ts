import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, Tray } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { IPC_CHANNELS } from '../shared/ipc.ts'
import { createCaptureController } from './capture.ts'
import { registerUpdater } from './updater.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.APP_ROOT = path.join(__dirname, '..')
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')
const APP_ICON_PATH = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public', 'icon.png')
  : path.join(RENDERER_DIST, 'icon.png')
const PRELOAD_PATH = path.join(__dirname, 'preload.mjs')
const settingsPath = path.join(app.getPath('userData'), 'settings.json')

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

const FULL_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+S'
const REGION_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+A'
const WINDOW_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+W'

let isQuitting = false
let mainWindow: BrowserWindow | null = null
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

function loadPage(win: BrowserWindow, htmlFile: string) {
  if (VITE_DEV_SERVER_URL) {
    win.loadURL(new URL(htmlFile, VITE_DEV_SERVER_URL).toString())
  } else {
    win.loadFile(path.join(RENDERER_DIST, htmlFile))
  }
}

const capture = createCaptureController({
  preloadPath: PRELOAD_PATH,
  settingsPath,
  loadPage,
  getMainWindow: () => mainWindow,
  onCursorChanged: (includeCursor) => {
    updateTrayMenu()
    mainWindow?.webContents.send(IPC_CHANNELS.CAPTURE_CURSOR_CHANGED, includeCursor)
  },
})

const updater = registerUpdater({
  isDev: Boolean(VITE_DEV_SERVER_URL || !app.isPackaged),
  isPortable,
  canAutoLaunch,
  getMainWindow: () => mainWindow,
  markQuitting: () => {
    isQuitting = true
  },
})

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 580,
    show: !startHidden,
    resizable: false,
    autoHideMenuBar: true,
    icon: APP_ICON_PATH,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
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
    { label: '전체화면 캡처', click: () => capture.captureFullScreen() },
    { label: '영역 선택 캡처', click: () => capture.startRegionCapture() },
    { label: '창 캡처', click: () => capture.startWindowCapture() },
    { type: 'separator' },
    {
      label: '마우스 커서 포함',
      type: 'checkbox',
      checked: capture.getIncludeCursor(),
      click: (menuItem) => {
        capture.setIncludeCursor(menuItem.checked)
      },
    },
    { type: 'separator' },
    { label: '업데이트 확인', click: () => updater.checkForUpdates(true) },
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

ipcMain.handle(IPC_CHANNELS.CAPTURE_TRIGGER, () =>
  capture.captureFullScreen({ hideMainWindow: true }),
)
ipcMain.handle(IPC_CHANNELS.CAPTURE_TRIGGER_REGION, () =>
  capture.startRegionCapture({ hideMainWindow: true }),
)
ipcMain.handle(IPC_CHANNELS.CAPTURE_TRIGGER_WINDOW, () => capture.startWindowCapture())
ipcMain.handle(IPC_CHANNELS.CAPTURE_GET_INCLUDE_CURSOR, () => capture.getIncludeCursor())
ipcMain.handle(IPC_CHANNELS.CAPTURE_SET_INCLUDE_CURSOR, (_event, value: boolean) =>
  capture.setIncludeCursor(Boolean(value)),
)
ipcMain.handle(
  IPC_CHANNELS.APP_GET_OPEN_AT_LOGIN,
  () => canAutoLaunch && app.getLoginItemSettings(LOGIN_ITEM_ARGS).openAtLogin,
)
ipcMain.handle(IPC_CHANNELS.APP_SET_OPEN_AT_LOGIN, (_event, value: boolean) => {
  if (!canAutoLaunch) return false
  app.setLoginItemSettings({ openAtLogin: Boolean(value), ...LOGIN_ITEM_ARGS })
  return app.getLoginItemSettings(LOGIN_ITEM_ARGS).openAtLogin
})

app.whenReady().then(() => {
  createWindow()
  createTray()
  updater.setupAutoUpdater()

  globalShortcut.register(FULL_CAPTURE_SHORTCUT, () => {
    capture.captureFullScreen()
  })
  globalShortcut.register(REGION_CAPTURE_SHORTCUT, () => {
    capture.startRegionCapture()
  })
  globalShortcut.register(WINDOW_CAPTURE_SHORTCUT, () => {
    capture.startWindowCapture()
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
