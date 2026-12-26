import { describe, expect, it } from 'vitest'
import {
  buildMacScreencaptureArgs,
  getCursorCapturePlan,
  isBitmapMostlyBlack,
  isSelectableWindow,
  parseWindowHandle,
  toPhysicalCursorPoint,
  toPhysicalRect,
} from './capture-utils.ts'

// width x height 크기의 BGRA 비트맵을 한 가지 색으로 채운다.
function solidBitmap(pixels: number, bgr: [number, number, number]): Uint8Array {
  const bmp = new Uint8Array(pixels * 4)
  for (let i = 0; i < pixels; i++) bmp.set([...bgr, 255], i * 4)
  return bmp
}

describe('isBitmapMostlyBlack', () => {
  const PIXELS = 400 * 300

  it('완전히 검은 화면은 true', () => {
    expect(isBitmapMostlyBlack(solidBitmap(PIXELS, [0, 0, 0]))).toBe(true)
  })

  it('밝은 화면은 false', () => {
    expect(isBitmapMostlyBlack(solidBitmap(PIXELS, [200, 200, 200]))).toBe(false)
  })

  it('검은 화면에 흰 점 하나가 있어도 true (작업 관리자 사례)', () => {
    const bmp = solidBitmap(PIXELS, [0, 0, 0])
    bmp.set([255, 255, 255, 255], 0)
    expect(isBitmapMostlyBlack(bmp)).toBe(true)
  })

  it('거의 검지만 완전히 검지는 않은 어두운 UI(채널 3 이하)는 true, 4 이상은 false', () => {
    expect(isBitmapMostlyBlack(solidBitmap(PIXELS, [3, 3, 3]))).toBe(true)
    expect(isBitmapMostlyBlack(solidBitmap(PIXELS, [4, 4, 4]))).toBe(false)
  })

  it('빈 비트맵은 캡처 실패로 보고 true', () => {
    expect(isBitmapMostlyBlack(new Uint8Array(0))).toBe(true)
  })
})

describe('parseWindowHandle', () => {
  it('window:<핸들>:<번호> 형식에서 핸들을 뽑는다', () => {
    expect(parseWindowHandle('window:12345:0')).toBe('12345')
  })

  it('숫자가 아니거나 형식이 다르면 null', () => {
    expect(parseWindowHandle('screen:0:0')).toBe('0') // 형식만 보고 숫자 여부를 판단한다
    expect(parseWindowHandle('window:abc:0')).toBeNull()
    expect(parseWindowHandle('window')).toBeNull()
    expect(parseWindowHandle('')).toBeNull()
  })
})

describe('isSelectableWindow', () => {
  it('일반 창은 선택 가능', () => {
    expect(isSelectableWindow('작업 관리자')).toBe(true)
    expect(isSelectableWindow('메모장')).toBe(true)
  })

  it('이름 없는 창, 앱 자신의 창, 시스템 보조 창은 제외', () => {
    expect(isSelectableWindow('')).toBe(false)
    expect(isSelectableWindow('화면 캡쳐')).toBe(false)
    expect(isSelectableWindow('창 선택')).toBe(false)
    expect(isSelectableWindow('캡처 편집')).toBe(false)
    expect(isSelectableWindow('IME Indicator')).toBe(false)
    expect(isSelectableWindow('Status')).toBe(false)
  })

  it('이름이 정확히 같을 때만 제외한다', () => {
    expect(isSelectableWindow('Status - Chrome')).toBe(true)
  })
})

describe('getCursorCapturePlan', () => {
  it('Windows는 실제 커서 교체만 쓰고 합성 커서 폴백을 절대 쓰지 않는다 (이중 커서 방지)', () => {
    expect(getCursorCapturePlan('win32')).toEqual({
      realCapture: 'powershell',
      fallback: 'none',
    })
  })

  it('macOS는 screencapture -C를 우선 쓰고 실패 시 합성 커서로 폴백한다', () => {
    expect(getCursorCapturePlan('darwin')).toEqual({
      realCapture: 'screencapture',
      fallback: 'synthetic',
    })
  })

  it('기타 플랫폼은 합성 커서만 사용한다', () => {
    expect(getCursorCapturePlan('linux')).toEqual({
      realCapture: 'none',
      fallback: 'synthetic',
    })
  })
})

describe('toPhysicalCursorPoint', () => {
  const bounds = { x: 0, y: 0, width: 1920, height: 1080 }

  it('디스플레이 안의 논리 좌표를 물리 픽셀로 변환한다', () => {
    expect(toPhysicalCursorPoint({ x: 100, y: 200 }, bounds, 1.5)).toEqual({ x: 150, y: 300 })
    expect(toPhysicalCursorPoint({ x: 0, y: 0 }, bounds, 2)).toEqual({ x: 0, y: 0 })
  })

  it('보조 모니터 오프셋을 빼고 배율을 적용한다', () => {
    const second = { x: 1920, y: 100, width: 1280, height: 720 }
    expect(toPhysicalCursorPoint({ x: 2020, y: 150 }, second, 2)).toEqual({ x: 200, y: 100 })
  })

  it('디스플레이 경계 밖이면 null을 반환한다', () => {
    expect(toPhysicalCursorPoint({ x: -1, y: 0 }, bounds, 1)).toBeNull()
    expect(toPhysicalCursorPoint({ x: 1920, y: 0 }, bounds, 1)).toBeNull()
    expect(toPhysicalCursorPoint({ x: 0, y: 1080 }, bounds, 1)).toBeNull()
  })
})

describe('toPhysicalRect', () => {
  it('정수 및 소수 DPI 배율을 반올림해 물리 픽셀 사각형으로 변환한다', () => {
    expect(toPhysicalRect({ x: 10, y: 20, width: 300, height: 200 }, 2)).toEqual({
      x: 20,
      y: 40,
      width: 600,
      height: 400,
    })
    expect(toPhysicalRect({ x: 10.2, y: 10.6, width: 100.3, height: 50.7 }, 1.5)).toEqual({
      x: 15,
      y: 16,
      width: 150,
      height: 76,
    })
  })
})

describe('buildMacScreencaptureArgs', () => {
  it('주 모니터 영역을 -R 단일 인자로 구성한다', () => {
    expect(buildMacScreencaptureArgs({ x: 0, y: 0, width: 1920, height: 1080 }, '/tmp/out.png')).toEqual([
      '-C',
      '-x',
      '-R0,0,1920,1080',
      '/tmp/out.png',
    ])
  })

  it('음수 좌표의 보조 모니터도 하나의 -R 인자로 전달한다', () => {
    expect(buildMacScreencaptureArgs({ x: -1920, y: 100, width: 1920, height: 1080 }, '/tmp/out.png')).toEqual([
      '-C',
      '-x',
      '-R-1920,100,1920,1080',
      '/tmp/out.png',
    ])
  })
})
