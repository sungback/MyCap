import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  WIN_CURSOR_CAPTURE_PS,
  WIN_PRINT_WINDOW_PS,
  WIN_SCREEN_CROP_PS,
} from './windows-scripts.ts'

const SCRIPTS = [
  ['WIN_CURSOR_CAPTURE_PS', WIN_CURSOR_CAPTURE_PS],
  ['WIN_PRINT_WINDOW_PS', WIN_PRINT_WINDOW_PS],
  ['WIN_SCREEN_CROP_PS', WIN_SCREEN_CROP_PS],
] as const

const VALIDATE_PS = `
param([string]$target)
$tokens = $null
$errors = $null
[void][System.Management.Automation.Language.Parser]::ParseFile($target, [ref]$tokens, [ref]$errors)
if ($errors -and $errors.Count -gt 0) {
  foreach ($e in $errors) { Write-Error $e.ToString() }
  exit 1
}
$content = Get-Content -Raw -LiteralPath $target
if ($content -match "(?s)Add-Type @'\\r?\\n(.*?)\\r?\\n'@") {
  $cs = $matches[1]
  Add-Type -TypeDefinition $cs
} else {
  Write-Error "Embedded Add-Type C# block not found"
  exit 2
}
`

describe('windows-scripts', () => {
  it.each(SCRIPTS)('%s는 필수 구조(param, DPI 인식, 리소스 Dispose, C# 블록)를 갖춘다', (_name, script) => {
    expect(script.trim().length).toBeGreaterThan(0)
    expect(script).toMatch(/\bparam\s*\(/)
    expect(script).toMatch(/SetProcessDPIAware\(\)/)
    expect(script).toMatch(/\.Dispose\(\)/)
    expect(script).toMatch(/Add-Type @'\r?\n[\s\S]+?\r?\n'@/)
  })

  it.skipIf(process.platform !== 'win32')(
    'Windows에서 모든 PowerShell 스크립트와 내장 C# 코드가 구문/컴파일 검증을 통과한다',
    () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mycap-ps-check-'))
      try {
        const validatorPath = path.join(tmpDir, 'validate.ps1')
        fs.writeFileSync(validatorPath, VALIDATE_PS, 'utf8')

        for (const [name, script] of SCRIPTS) {
          const scriptPath = path.join(tmpDir, `${name}.ps1`)
          fs.writeFileSync(scriptPath, script, 'utf8')
          execFileSync(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', validatorPath, scriptPath],
            { stdio: 'pipe', windowsHide: true },
          )
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    },
    30_000,
  )
})
