// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/client-logger';

vi.mock('storybook/internal/client-logger', () => ({ logger: { warn: vi.fn() } }));

describe('resetMousePositionBeforeTests', () => {
  const resetMousePosition = vi.fn();

  const importWithCommand = async (command: unknown = resetMousePosition) => {
    vi.doMock('vitest/browser', () => ({ commands: { resetMousePosition: command } }));
    return import('./setup-file.browser.4.ts');
  };

  const movePointer = (isTrusted: boolean) => {
    const event = new PointerEvent('pointermove');
    Object.defineProperty(event, 'isTrusted', { value: isTrusted });
    document.body.dispatchEvent(event);
  };

  beforeEach(() => {
    resetMousePosition.mockReset().mockResolvedValue(undefined);
    vi.mocked(logger.warn).mockClear();
  });

  afterEach(() => {
    delete (window as { __STORYBOOK_VITEST_CURSOR_RESET__?: boolean })
      .__STORYBOOK_VITEST_CURSOR_RESET__;
    vi.resetModules();
    vi.doUnmock('vitest/browser');
  });

  it('resets the mouse position once while the cursor stays put', async () => {
    const { resetMousePositionBeforeTests } = await importWithCommand();

    await resetMousePositionBeforeTests();
    await resetMousePositionBeforeTests();

    expect(resetMousePosition).toHaveBeenCalledTimes(1);
  });

  it('keeps the reset across test files in the same page', async () => {
    await (await importWithCommand()).resetMousePositionBeforeTests();
    vi.resetModules();

    await (await importWithCommand()).resetMousePositionBeforeTests();

    expect(resetMousePosition).toHaveBeenCalledTimes(1);
  });

  it('resets the mouse position again after a real pointer move', async () => {
    const { resetMousePositionBeforeTests } = await importWithCommand();
    await resetMousePositionBeforeTests();

    movePointer(true);
    await resetMousePositionBeforeTests();

    expect(resetMousePosition).toHaveBeenCalledTimes(2);
  });

  it('ignores synthetic pointer events', async () => {
    const { resetMousePositionBeforeTests } = await importWithCommand();
    await resetMousePositionBeforeTests();

    movePointer(false);
    await resetMousePositionBeforeTests();

    expect(resetMousePosition).toHaveBeenCalledTimes(1);
  });

  it('does not fail the test when the command fails, and retries before the next test', async () => {
    resetMousePosition.mockRejectedValueOnce(new Error('empty'));
    const { resetMousePositionBeforeTests } = await importWithCommand();

    await expect(resetMousePositionBeforeTests()).resolves.toBeUndefined();
    await resetMousePositionBeforeTests();

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(resetMousePosition).toHaveBeenCalledTimes(2);
  });

  it('does nothing when resetMousePosition is not callable', async () => {
    const { resetMousePositionBeforeTests } = await importWithCommand('not-a-function');

    await expect(resetMousePositionBeforeTests()).resolves.toBeUndefined();
  });
});
