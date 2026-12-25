// 렌더러(편집기/영역 선택)에서 공유하는 순수 좌표·히스토리 로직.

import type { SelectionRect } from '../shared/ipc.ts'

export type Point = { x: number; y: number }

export function normalizeRect(from: Point, to: Point): SelectionRect {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  }
}

export function mapClientPointToCanvas(
  client: Point,
  bounds: { left: number; top: number; width: number; height: number },
  canvasSize: { width: number; height: number },
): Point {
  if (bounds.width <= 0 || bounds.height <= 0) return { x: 0, y: 0 }
  const scaleX = canvasSize.width / bounds.width
  const scaleY = canvasSize.height / bounds.height
  const x = (client.x - bounds.left) * scaleX
  const y = (client.y - bounds.top) * scaleY
  return {
    x: Math.min(Math.max(x, 0), canvasSize.width),
    y: Math.min(Math.max(y, 0), canvasSize.height),
  }
}

export function pushBoundedHistory<T>(history: T[], item: T, maxItems = 20): void {
  history.push(item)
  while (history.length > maxItems) history.shift()
}
