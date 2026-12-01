import { beforeEach } from 'vitest';

import { commands } from 'vitest/browser';

import { logger } from 'storybook/internal/client-logger';

import { isFunction } from 'es-toolkit/predicate';

// sessionStorage is shared by every test file's iframe in a page, and so is the page's cursor.
const CURSOR_RESET_KEY = 'storybook-addon-vitest-cursor-reset';

const markCursorMoved = (event: PointerEvent) => {
  if (event.isTrusted) {
    sessionStorage.removeItem(CURSOR_RESET_KEY);
  }
};

export const resetMousePositionBeforeTests = async () => {
  if (!('resetMousePosition' in commands) || !isFunction(commands.resetMousePosition)) {
    return;
  }
  if (sessionStorage.getItem(CURSOR_RESET_KEY)) {
    return;
  }
  try {
    await commands.resetMousePosition();
    sessionStorage.setItem(CURSOR_RESET_KEY, 'true');
  } catch (error) {
    logger.warn('Storybook could not move the cursor away from the story before this test', error);
  }
};

window.addEventListener('pointerover', markCursorMoved, { capture: true });
window.addEventListener('pointermove', markCursorMoved, { capture: true });

beforeEach(async () => {
  await resetMousePositionBeforeTests();
});
