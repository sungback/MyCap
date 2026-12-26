// 편집기 윈도우의 키보드 단축키 매핑 (DOM/Electron 의존 없는 순수 로직).

export type EditorShortcutAction = 'undo' | 'redo' | 'save' | 'close'

export type KeyEventLike = {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
}

export function resolveEditorShortcut(
  event: KeyEventLike,
  isEditingText: boolean,
): EditorShortcutAction | null {
  if (isEditingText) return null

  const mod = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()

  if (key === 'escape' && !mod && !event.altKey) return 'close'
  if (!mod || event.altKey) return null

  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
  if (key === 's' && !event.shiftKey) return 'save'

  return null
}
