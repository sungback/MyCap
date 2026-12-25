import { app, ipcMain, Notification, shell, type BrowserWindow } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { autoUpdater } from 'electron-updater'
import { IPC_CHANNELS, type UpdateInfo, type UpdateStatus } from '../shared/ipc.ts'
import { pickMacZip } from './update-utils.ts'

const execFileAsync = promisify(execFile)
const RELEASES_LATEST_URL = 'https://github.com/sungback/MyCap/releases/latest'

export interface UpdaterDeps {
  isDev: boolean
  isPortable: boolean
  canAutoLaunch: boolean
  getMainWindow: () => BrowserWindow | null
  markQuitting: () => void
}

export interface UpdaterController {
  setupAutoUpdater: () => void
  checkForUpdates: (isManual?: boolean) => void
}

export function registerUpdater(deps: UpdaterDeps): UpdaterController {
  let isManualUpdateCheck = false
  let availableUpdateVersion: string | null = null
  let availableZipUrl: string | null = null
  let availableZipSha512: string | null = null
  let stagedMacApp: string | null = null

  function broadcastUpdateStatus(status: UpdateStatus) {
    deps.getMainWindow()?.webContents.send(IPC_CHANNELS.UPDATE_STATUS, status)
  }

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
    deps.markQuitting()
    app.quit()
    return true
  }

  function setupAutoUpdater() {
    if (deps.isDev) return

    autoUpdater.logger = console
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false

    autoUpdater.on('checking-for-update', () => {
      broadcastUpdateStatus({ state: 'checking' })
    })

    if (deps.isPortable) {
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
          shell.openExternal(RELEASES_LATEST_URL)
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
          const win = deps.getMainWindow()
          win?.show()
          win?.focus()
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
          deps.markQuitting()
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
    if (deps.isDev) {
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
    autoUpdater.checkForUpdates().catch((err: unknown) => {
      console.error('Manual update check failed:', err)
      const message = err instanceof Error ? err.message : '업데이트 확인 중 오류가 발생했습니다.'
      broadcastUpdateStatus({ state: 'error', message })
      if (isManual) {
        new Notification({
          title: '업데이트 확인 실패',
          body: '업데이트 확인 중 오류가 발생했습니다.',
        }).show()
      }
    })
  }

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_GET_INFO,
    (): UpdateInfo => ({
      version: app.getVersion(),
      isPortable: deps.isPortable,
      canAutoLaunch: deps.canAutoLaunch,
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
        shell.openExternal(RELEASES_LATEST_URL)
      }
      return
    }
    deps.markQuitting()
    autoUpdater.quitAndInstall(true, true)
  })
  ipcMain.handle(IPC_CHANNELS.UPDATE_OPEN_DOWNLOAD_PAGE, () => {
    shell.openExternal(RELEASES_LATEST_URL)
  })

  return { setupAutoUpdater, checkForUpdates }
}
