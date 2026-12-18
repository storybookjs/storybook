import type { API_Action, API_KeyCollection } from '../modules/shortcuts.ts';
import { isMacLike } from './platform.ts';

export type { API_KeyCollection } from '../modules/shortcuts.ts';

export const controlOrMetaSymbol = () => (isMacLike() ? '⌘' : 'ctrl');
export const controlOrMetaKey = () => (isMacLike() ? 'meta' : 'control');
export const optionOrAltSymbol = () => (isMacLike() ? '⌥' : 'alt');

export const isShortcutTaken = (arr1: string[], arr2: string[]): boolean =>
  JSON.stringify(arr1) === JSON.stringify(arr2);

/** Whether a shortcut has keys. An action that is configured with `false` has none. */
export const hasShortcut = (
  shortcut: API_KeyCollection | null | undefined
): shortcut is API_KeyCollection => !!shortcut?.length;

/**
 * Whether a binding is reserved. Overlays across the manager close on a bare Escape, which a
 * binding would swallow at the document level before an overlay receives it.
 */
export const isReservedShortcut = (shortcut: API_KeyCollection): boolean =>
  shortcut.length === 1 && shortcut[0] === 'escape';

/** Shortcuts that react-aria handles, so they can be neither changed nor configured. */
export const hardcodedShortcutActions: readonly API_Action[] = [
  'goToPreviousLandmark',
  'goToNextLandmark',
];

// A subset of `KeyboardEvent` that's serialized over the channel, see `PreviewWeb.tsx`
export type KeyboardEventLike = Pick<
  KeyboardEvent,
  'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'key' | 'code' | 'keyCode' | 'preventDefault'
>;

// Map a keyboard event to a keyboard shortcut
// NOTE: if we change the fields on the event that we need, we'll need to update the serialization in core/preview/start.js
export const eventToShortcut = (e: KeyboardEventLike): (string | string[])[] | null => {
  // Meta key only doesn't map to a shortcut
  if (['Meta', 'Alt', 'Control', 'Shift', 'Tab'].includes(e.key)) {
    return null;
  }

  const keys = [];
  if (e.altKey) {
    keys.push('alt');
  }
  if (e.ctrlKey) {
    keys.push('control');
  }
  if (e.metaKey) {
    keys.push('meta');
  }
  if (e.shiftKey) {
    keys.push('shift');
  }

  // Derive a key from the physical code (letter/digit/punctuation) when needed
  const codeUpper = e.code?.toUpperCase();
  const codeToCharMap: Record<string, string> = {
    MINUS: '-',
    EQUAL: '=',
    BRACKETLEFT: '[',
    BRACKETRIGHT: ']',
    BACKSLASH: '\\',
    SEMICOLON: ';',
    QUOTE: "'",
    BACKQUOTE: '`',
    COMMA: ',',
    PERIOD: '.',
    SLASH: '/',
  };
  const codeChar = codeUpper
    ? codeUpper.startsWith('KEY') && codeUpper.length === 4
      ? codeUpper.replace('KEY', '')
      : codeUpper.startsWith('DIGIT')
        ? codeUpper.replace('DIGIT', '')
        : codeToCharMap[codeUpper]
    : undefined;

  if (e.key && e.key.length === 1 && e.key !== ' ') {
    const key = e.key.toUpperCase();
    // Using `event.code` to support `alt (option) + <key>` on macOS which returns special characters
    // See full list of event.code here:
    // https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_code_values
    const code = codeChar;

    if (code && code.length === 1 && code !== key) {
      keys.push([key, code]);
    } else {
      keys.push(key);
    }
  } else if (e.key === 'Dead' && codeChar) {
    // Handle dead keys (e.g., Option+E on macOS) by using the physical key from code
    keys.push(codeChar);
  }
  if (e.key === ' ') {
    keys.push('space');
  }
  if (e.key === 'Escape') {
    keys.push('escape');
  }
  if (e.key === 'ArrowRight') {
    keys.push('ArrowRight');
  }
  if (e.key === 'ArrowDown') {
    keys.push('ArrowDown');
  }
  if (e.key === 'ArrowUp') {
    keys.push('ArrowUp');
  }
  if (e.key === 'ArrowLeft') {
    keys.push('ArrowLeft');
  }

  return keys.length > 0 ? keys : null;
};

export const shortcutMatchesShortcut = (
  inputShortcut: (string | string[])[],
  shortcut: API_KeyCollection
): boolean => {
  if (!inputShortcut || !shortcut) {
    return false;
  }

  if (inputShortcut.join('').startsWith('shift/')) {
    // shift is optional for `/`
    inputShortcut.shift();
  }

  if (inputShortcut.length !== shortcut.length) {
    return false;
  }
  return !inputShortcut.find((input, i) =>
    Array.isArray(input) ? !input.includes(shortcut[i]) : input !== shortcut[i]
  );
};

// Should this keyboard event trigger this keyboard shortcut?
export const eventMatchesShortcut = (
  e: KeyboardEventLike,
  shortcut: API_KeyCollection
): boolean => {
  return shortcutMatchesShortcut(eventToShortcut(e)!, shortcut);
};

/**
 * Returns a human-readable symbol for a keyboard key.
 *
 * @param key The key to convert to a symbol.
 * @returns A string that a human could understand as that keyboard key.
 */
export const keyToSymbol = (key: string): string => {
  if (key === 'alt') {
    return optionOrAltSymbol();
  }
  if (key === 'control') {
    return '⌃';
  }
  if (key === 'meta') {
    return '⌘';
  }
  if (key === 'shift') {
    return '⇧​';
  }
  if (key === 'Enter' || key === 'Backspace' || key === 'Esc') {
    return '';
  }
  if (key === ' ') {
    return 'SPACE';
  }
  if (key === 'ArrowUp') {
    return '↑';
  }
  if (key === 'ArrowDown') {
    return '↓';
  }
  if (key === 'ArrowLeft') {
    return '←';
  }
  if (key === 'ArrowRight') {
    return '→';
  }
  return key?.toUpperCase();
};

// Display the shortcut as a human readable string
export const shortcutToHumanString = (shortcut: API_KeyCollection): string => {
  return shortcut.map(keyToSymbol).join(' ');
};

// Display the shortcut for use in an aria-keyshortcuts attribute
export const shortcutToAriaKeyshortcuts = (shortcut: API_KeyCollection): string => {
  return shortcut
    .map((shortcut) => {
      // aria-keyshortcuts needs `+` translated
      if (shortcut === '+') {
        return 'plus';
      }

      if (shortcut === ' ') {
        return 'space';
      }

      return shortcut;
    })
    .join('+');
};
