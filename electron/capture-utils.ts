// 캡처 관련 순수 로직(Electron 의존 없음). 단위 테스트 대상이다.

import type { SelectionRect } from '../shared/ipc.ts'

export type CursorCapturePlan = {
  realCapture: 'powershell' | 'screencapture' | 'none'
  fallback: 'none' | 'synthetic'
}

/**
 * OS별 커서 포함 캡처 전략을 결정한다.
 * Windows는 이중 커서가 발생하므로 합성 커서 폴백을 절대 사용하지 않는다. (AGENTS.md 참고)
 */
export function getCursorCapturePlan(platform: NodeJS.Platform): CursorCapturePlan {
  if (platform === 'win32') return { realCapture: 'powershell', fallback: 'none' }
  if (platform === 'darwin') return { realCapture: 'screencapture', fallback: 'synthetic' }
  return { realCapture: 'none', fallback: 'synthetic' }
}

/** 디스플레이 논리 커서 좌표를 물리 픽셀 좌표로 변환한다. 디스플레이 밖이면 null. */
export function toPhysicalCursorPoint(
  cursorPoint: { x: number; y: number },
  bounds: SelectionRect,
  scaleFactor: number,
): { x: number; y: number } | null {
  if (
    cursorPoint.x < bounds.x ||
    cursorPoint.x >= bounds.x + bounds.width ||
    cursorPoint.y < bounds.y ||
    cursorPoint.y >= bounds.y + bounds.height
  ) {
    return null
  }
  return {
    x: Math.round((cursorPoint.x - bounds.x) * scaleFactor),
    y: Math.round((cursorPoint.y - bounds.y) * scaleFactor),
  }
}

/** 오버레이에서 전달된 논리 영역 사각형을 물리 픽셀 사각형으로 변환한다. */
export function toPhysicalRect(rect: SelectionRect, scaleFactor: number): SelectionRect {
  return {
    x: Math.round(rect.x * scaleFactor),
    y: Math.round(rect.y * scaleFactor),
    width: Math.round(rect.width * scaleFactor),
    height: Math.round(rect.height * scaleFactor),
  }
}

/**
 * macOS screencapture 명령 인자를 만든다.
 * -R x,y,w,h를 하나의 인자로 붙여 보조 모니터의 음수 좌표가 옵션으로 오인되지 않도록 한다.
 */
export function buildMacScreencaptureArgs(bounds: SelectionRect, outPath: string): string[] {
  return ['-C', '-x', `-R${bounds.x},${bounds.y},${bounds.width},${bounds.height}`, outPath]
}

const BYTES_PER_PIXEL = 4 // BGRA
const SAMPLE_EVERY_N_PIXELS = 97
const BLACK_MAX_CHANNEL = 3
const MIN_LIT_RATIO = 0.01

/**
 * BGRA 비트맵을 듬성듬성 샘플링해서 밝은 픽셀이 1% 미만이면 "검은 화면"으로 본다.
 * 검은 화면에 흰 점이 하나 찍히는 경우가 있어 "하나라도 밝으면 정상"으로 판단하지 않는다.
 */
export function isBitmapMostlyBlack(bmp: Uint8Array): boolean {
  const step = BYTES_PER_PIXEL * SAMPLE_EVERY_N_PIXELS
  let total = 0
  let lit = 0
  for (let i = 0; i + 2 < bmp.length; i += step) {
    total++
    if (bmp[i] > BLACK_MAX_CHANNEL || bmp[i + 1] > BLACK_MAX_CHANNEL || bmp[i + 2] > BLACK_MAX_CHANNEL) {
      lit++
    }
  }
  return total === 0 || lit / total < MIN_LIT_RATIO
}

/** desktopCapturer 소스 ID("window:12345:0")에서 창 핸들(숫자 문자열)을 뽑는다. 형식이 다르면 null. */
export function parseWindowHandle(sourceId: string): string | null {
  const handle = sourceId.split(':')[1]
  return handle !== undefined && /^\d+$/.test(handle) ? handle : null
}

const OWN_WINDOW_TITLES = new Set(['화면 캡쳐', '창 선택', '캡처 편집'])
// 사용자가 캡처할 일이 없는 시스템 보조 창(입력기 표시 등). 이름이 정확히 일치할 때만 제외한다.
const SYSTEM_HELPER_WINDOW_TITLES = new Set(['IME Indicator', 'Status'])

/** 창 선택 목록에 보여 줄 창인지 판단한다. (이름이 없는 창, 앱 자신의 창, 시스템 보조 창은 제외) */
export function isSelectableWindow(name: string): boolean {
  return name !== '' && !OWN_WINDOW_TITLES.has(name) && !SYSTEM_HELPER_WINDOW_TITLES.has(name)
}
