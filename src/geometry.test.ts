import { describe, expect, it } from 'vitest'
import { mapClientPointToCanvas, normalizeRect, pushBoundedHistory } from './geometry.ts'

describe('normalizeRect', () => {
  it('4방향 드래그 모두 양수 width/height 사각형으로 정규화한다', () => {
    expect(normalizeRect({ x: 10, y: 20 }, { x: 110, y: 70 })).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    })
    expect(normalizeRect({ x: 110, y: 70 }, { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    })
    expect(normalizeRect({ x: 110, y: 20 }, { x: 10, y: 70 })).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    })
    expect(normalizeRect({ x: 10, y: 70 }, { x: 110, y: 20 })).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    })
  })

  it('같은 점을 넘기면 크기 0 사각형을 반환한다', () => {
    expect(normalizeRect({ x: 50, y: 60 }, { x: 50, y: 60 })).toEqual({
      x: 50,
      y: 60,
      width: 0,
      height: 0,
    })
  })
})

describe('mapClientPointToCanvas', () => {
  it('1:1 크기에서는 오프셋만 보정한다', () => {
    expect(
      mapClientPointToCanvas(
        { x: 120, y: 80 },
        { left: 20, top: 30, width: 400, height: 300 },
        { width: 400, height: 300 },
      ),
    ).toEqual({ x: 100, y: 50 })
  })

  it('축소 표시된 캔버스 좌표를 원본 해상도 좌표로 환산한다', () => {
    expect(
      mapClientPointToCanvas(
        { x: 250, y: 150 },
        { left: 50, top: 50, width: 400, height: 200 },
        { width: 800, height: 400 },
      ),
    ).toEqual({ x: 400, y: 200 })
  })

  it('캔버스 밖 좌표는 4면 모두 경계로 클램프한다', () => {
    const bounds = { left: 10, top: 20, width: 200, height: 100 }
    const size = { width: 400, height: 200 }
    expect(mapClientPointToCanvas({ x: -50, y: -50 }, bounds, size)).toEqual({ x: 0, y: 0 })
    expect(mapClientPointToCanvas({ x: 500, y: 500 }, bounds, size)).toEqual({ x: 400, y: 200 })
  })

  it('표시 크기가 0이면 0으로 나누지 않고 원점을 반환한다', () => {
    expect(
      mapClientPointToCanvas(
        { x: 100, y: 100 },
        { left: 0, top: 0, width: 0, height: 100 },
        { width: 400, height: 300 },
      ),
    ).toEqual({ x: 0, y: 0 })
    expect(
      mapClientPointToCanvas(
        { x: 100, y: 100 },
        { left: 0, top: 0, width: 100, height: 0 },
        { width: 400, height: 300 },
      ),
    ).toEqual({ x: 0, y: 0 })
  })
})

describe('pushBoundedHistory', () => {
  it('기본 최대 20개까지 유지하고 초과분은 가장 오래된 항목부터 버린다', () => {
    const history: number[] = []
    for (let i = 1; i <= 25; i++) pushBoundedHistory(history, i)
    expect(history).toHaveLength(20)
    expect(history[0]).toBe(6)
    expect(history[19]).toBe(25)
  })

  it('사용자 지정 최대 개수를 따른다', () => {
    const history: string[] = []
    pushBoundedHistory(history, 'a', 2)
    pushBoundedHistory(history, 'b', 2)
    pushBoundedHistory(history, 'c', 2)
    expect(history).toEqual(['b', 'c'])
  })
})
