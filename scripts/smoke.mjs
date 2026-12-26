import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mycap-smoke-'))

const pageErrors = []
const consoleErrors = []

let app
try {
  app = await electron.launch({
    args: [ROOT, '--hidden', `--user-data-dir=${tmpDir}`],
  })

  const page = await app.firstWindow()
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.waitForLoadState('domcontentloaded')
  await page
    .locator('.version-info')
    .filter({ hasText: `v${pkg.version}` })
    .waitFor({ state: 'attached', timeout: 10_000 })

  const title = await page.title()
  assert.equal(title, '화면 캡쳐', `Unexpected window title: ${title}`)

  const versionText = (await page.locator('.version-info').innerText()).trim()
  assert.ok(
    versionText.includes(`v${pkg.version}`),
    `Expected .version-info to include v${pkg.version}, got "${versionText}"`,
  )

  const apis = await page.evaluate(async () => {
    const hasCaptureApi = Boolean(window.captureApi)
    const hasUpdateApi = Boolean(window.updateApi)
    const info = await window.updateApi?.getInfo()
    const initialCursor = await window.captureApi?.getIncludeCursor()
    const updatedCursor = await window.captureApi?.setIncludeCursor(true)
    return { hasCaptureApi, hasUpdateApi, info, initialCursor, updatedCursor }
  })

  assert.equal(apis.hasCaptureApi, true, 'window.captureApi is missing')
  assert.equal(apis.hasUpdateApi, true, 'window.updateApi is missing')
  assert.equal(apis.info?.version, pkg.version, `Unexpected updateApi version: ${apis.info?.version}`)
  assert.equal(apis.info?.platform, process.platform, `Unexpected platform: ${apis.info?.platform}`)
  assert.equal(apis.initialCursor, false, 'Expected initial includeCursor to be false')
  assert.equal(apis.updatedCursor, true, 'Expected setIncludeCursor(true) to return true')

  const savedSettings = JSON.parse(fs.readFileSync(path.join(tmpDir, 'settings.json'), 'utf8'))
  assert.deepEqual(savedSettings, { includeCursor: true }, 'settings.json did not persist includeCursor')

  const initialLayout = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    clientHeight: document.documentElement.clientHeight,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
  }))
  assert.ok(
    initialLayout.clientHeight >= 500,
    `Expected main window clientHeight >= 500, got ${initialLayout.clientHeight}`,
  )
  assert.ok(
    initialLayout.scrollHeight <= initialLayout.clientHeight,
    `Vertical overflow detected (initial): scrollHeight=${initialLayout.scrollHeight} > clientHeight=${initialLayout.clientHeight}`,
  )
  assert.ok(
    initialLayout.scrollWidth <= initialLayout.clientWidth,
    `Horizontal overflow detected (initial): scrollWidth=${initialLayout.scrollWidth} > clientWidth=${initialLayout.clientWidth}`,
  )

  await page.locator('.check-update-btn').click({ force: true })
  await page.locator('.update-message.success').waitFor({ state: 'attached', timeout: 10_000 })

  const afterBannerLayout = await page.evaluate(() => ({
    clientHeight: document.documentElement.clientHeight,
    scrollHeight: document.documentElement.scrollHeight,
  }))
  assert.ok(
    afterBannerLayout.scrollHeight <= afterBannerLayout.clientHeight,
    `Vertical overflow detected (with update banner): scrollHeight=${afterBannerLayout.scrollHeight} > clientHeight=${afterBannerLayout.clientHeight}`,
  )

  await page.emulateMedia({ colorScheme: 'dark' })
  const darkCheck = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    clientWidth: document.documentElement.clientWidth,
    clientHeight: document.documentElement.clientHeight,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
  }))
  assert.equal(darkCheck.bg, 'rgb(22, 23, 29)', `Expected dark mode body background, got ${darkCheck.bg}`)
  assert.ok(
    darkCheck.scrollHeight <= darkCheck.clientHeight && darkCheck.scrollWidth <= darkCheck.clientWidth,
    `Overflow detected in dark mode: ${JSON.stringify(darkCheck)}`,
  )

  assert.deepEqual(pageErrors, [], `Unexpected pageerror(s): ${pageErrors.join('; ')}`)
  assert.deepEqual(consoleErrors, [], `Unexpected console error(s): ${consoleErrors.join('; ')}`)

  console.log(
    `Smoke test passed: v${pkg.version} (${process.platform}), viewport ${initialLayout.clientWidth}x${initialLayout.clientHeight}, initial scrollHeight=${initialLayout.scrollHeight}, banner scrollHeight=${afterBannerLayout.scrollHeight}`,
  )
} finally {
  if (app) await app.close()
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
