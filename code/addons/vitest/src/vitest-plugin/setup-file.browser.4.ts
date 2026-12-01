import { beforeEach } from 'vitest';

import { commands } from 'vitest/browser';

import { logger } from 'storybook/internal/client-logger';

import { isFunction } from 'es-toolkit/predicate';

// The cursor belongs to the page, which outlives each test file's iframe, so the flag lives there too.
const page = window.parent as typeof window & { __STORYBOOK_VITEST_CURSOR_RESET__?: boolean };

const markCursorMoved = (event: PointerEvent) => {
  if (event.isTrusted) {
    page.__STORYBOOK_VITEST_CURSOR_RESET__ = false;
  }
};

export const resetMousePositionBeforeTests = async () => {
  if (!('resetMousePosition' in commands) || !isFunction(commands.resetMousePosition)) {
    return;
  }
  if (page.__STORYBOOK_VITEST_CURSOR_RESET__) {
    return;
  }
  try {
    await commands.resetMousePosition();
    page.__STORYBOOK_VITEST_CURSOR_RESET__ = true;
  } catch (error) {
    logger.warn(
      'Storybook could not move the cursor away from the story, so hover styles may apply in this test',
      error
    );
  }
};

window.addEventListener('pointerover', markCursorMoved, { capture: true });
window.addEventListener('pointermove', markCursorMoved, { capture: true });

beforeEach(async () => {
  await resetMousePositionBeforeTests();
});
