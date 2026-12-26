import { describe, expect, it } from 'vitest'
import { resolveEditorShortcut, type KeyEventLike } from './editor-shortcuts.ts'

const key = (overrides: Partial<KeyEventLike>): KeyEventLike => ({
  key: '',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...overrides,
})

describe('resolveEditorShortcut', () => {
  it('Ctrl/Cmd+Z는 undo, Ctrl/Cmd+Shift+Z와 Ctrl/Cmd+Y는 redo로 매핑한다', () => {
    expect(resolveEditorShortcut(key({ key: 'z', ctrlKey: true }), false)).toBe('undo')
    expect(resolveEditorShortcut(key({ key: 'z', metaKey: true }), false)).toBe('undo')
    expect(resolveEditorShortcut(key({ key: 'Z', ctrlKey: true, shiftKey: true }), false)).toBe('redo')
    expect(resolveEditorShortcut(key({ key: 'z', metaKey: true, shiftKey: true }), false)).toBe('redo')
    expect(resolveEditorShortcut(key({ key: 'y', ctrlKey: true }), false)).toBe('redo')
  })

  it('Ctrl/Cmd+S는 save, 단독 Escape는 close로 매핑한다', () => {
    expect(resolveEditorShortcut(key({ key: 's', ctrlKey: true }), false)).toBe('save')
    expect(resolveEditorShortcut(key({ key: 'S', metaKey: true }), false)).toBe('save')
    expect(resolveEditorShortcut(key({ key: 'Escape' }), false)).toBe('close')
  })

  it('텍스트 입력 중에는 모든 편집기 전역 단축키를 무시한다', () => {
    expect(resolveEditorShortcut(key({ key: 'z', ctrlKey: true }), true)).toBeNull()
    expect(resolveEditorShortcut(key({ key: 's', metaKey: true }), true)).toBeNull()
    expect(resolveEditorShortcut(key({ key: 'Escape' }), true)).toBeNull()
  })

  it('조합이 맞지 않는 키는 null을 반환한다', () => {
    expect(resolveEditorShortcut(key({ key: 'z' }), false)).toBeNull()
    expect(resolveEditorShortcut(key({ key: 's', altKey: true, ctrlKey: true }), false)).toBeNull()
    expect(resolveEditorShortcut(key({ key: 'Escape', ctrlKey: true }), false)).toBeNull()
  })
})
