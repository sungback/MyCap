import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { IPC_CHANNELS } from '../shared/ipc.ts'

// AGENTS.md §3 핵심 주의사항 및 하네스 불변식을 기계적으로 검증한다.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readText = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const readJson = (rel: string) => JSON.parse(readText(rel))

function readElectronSources(): string {
  const dir = path.join(ROOT, 'electron')
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .map((file) => fs.readFileSync(path.join(dir, file), 'utf8'))
    .join('\n')
}

describe('project & harness invariants', () => {
  it('package.json mac.target은 dmg와 zip을 모두 포함한다 (latest-mac.yml 생성 필수)', () => {
    const pkg = readJson('package.json')
    expect(pkg.build.mac.target).toContain('dmg')
    expect(pkg.build.mac.target).toContain('zip')
  })

  it('package.json win.target은 nsis와 portable을 모두 포함한다', () => {
    const pkg = readJson('package.json')
    expect(pkg.build.win.target).toContain('nsis')
    expect(pkg.build.win.target).toContain('portable')
  })

  it('package.json과 package-lock.json 버전이 일치한다', () => {
    const pkg = readJson('package.json')
    const lock = readJson('package-lock.json')
    expect(lock.version).toBe(pkg.version)
    expect(lock.packages[''].version).toBe(pkg.version)
  })

  it('IPC_CHANNELS 값은 모두 비어 있지 않고 중복이 없다', () => {
    const values = Object.values(IPC_CHANNELS)
    expect(values.every((v) => v.length > 0)).toBe(true)
    expect(new Set(values).size).toBe(values.length)
  })

  it('electron/*.ts는 nativeImage.createFromBitmap에 scaleFactor를 넘기지 않는다 (crop 이중 배율 방지)', () => {
    const sources = readElectronSources()
    const calls = [...sources.matchAll(/nativeImage\.createFromBitmap\(([\s\S]*?)\)/g)]
    expect(calls.length).toBeGreaterThan(0)
    for (const [, args] of calls) {
      expect(args).not.toMatch(/scaleFactor/)
    }
  })

  it('electron/*.ts는 사용자 동의 기반 업데이트 정책을 유지한다', () => {
    const sources = readElectronSources()
    expect(sources).toMatch(/autoUpdater\.autoDownload\s*=\s*false/)
    expect(sources).toMatch(/autoUpdater\.autoInstallOnAppQuit\s*=\s*false/)
  })

  it('모든 BrowserWindow는 contextIsolation: true, nodeIntegration: false를 명시한다', () => {
    const sources = readElectronSources()
    const blocks = [...sources.matchAll(/new BrowserWindow\(\{([\s\S]*?)\n\s*\}\)/g)]
    expect(blocks.length).toBeGreaterThanOrEqual(4)
    for (const [, body] of blocks) {
      expect(body).toMatch(/contextIsolation\s*:\s*true/)
      expect(body).toMatch(/nodeIntegration\s*:\s*false/)
    }
  })
})
