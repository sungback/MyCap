import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { IPC_CHANNELS } from '../shared/ipc.ts'

// AGENTS.md §3 핵심 주의사항 및 하네스 불변식을 기계적으로 검증한다.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readText = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const readJson = (rel: string) => JSON.parse(readText(rel))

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

  it('main.ts는 nativeImage.createFromBitmap에 scaleFactor를 넘기지 않는다 (crop 이중 배율 방지)', () => {
    const main = readText('electron/main.ts')
    const calls = [...main.matchAll(/nativeImage\.createFromBitmap\(([\s\S]*?)\)/g)]
    expect(calls.length).toBeGreaterThan(0)
    for (const [, args] of calls) {
      expect(args).not.toMatch(/scaleFactor/)
    }
  })

  it('main.ts는 사용자 동의 기반 업데이트 정책을 유지한다', () => {
    const main = readText('electron/main.ts')
    expect(main).toMatch(/autoUpdater\.autoDownload\s*=\s*false/)
    expect(main).toMatch(/autoUpdater\.autoInstallOnAppQuit\s*=\s*false/)
  })
})
