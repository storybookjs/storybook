// What waits for the editor: a key, or text that was typed or pasted.
export type Held = KeyboardEvent | { text: string; paste: boolean };

// A key the browser or a keyboard does itself: one that composes or is still to be composed, one
// that leaves the editor, Escape, the function keys, a modifier on its own and the context menu's,
// and the clipboard's, whose text comes as a paste, on whatever layout.
export const own = (event: KeyboardEvent) =>
  event.isComposing ||
  event.keyCode === 229 ||
  [
    'Dead',
    'Unidentified',
    'Tab',
    'Escape',
    'Insert',
    'Shift',
    'Control',
    'Alt',
    'AltGraph',
    'Meta',
    'CapsLock',
    'ContextMenu',
  ].includes(event.key) ||
  /^F\d+$/.test(event.key) ||
  (event.shiftKey && event.key === 'Delete') ||
  ((event.ctrlKey || event.metaKey) &&
    (/^[cvx]$/i.test(event.key) || ['KeyC', 'KeyV', 'KeyX'].includes(event.code)));
