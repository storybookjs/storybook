import { expect, it, vi } from 'vitest';

import { FORCE_REMOUNT } from 'storybook/internal/core-events';

import { EVENTS } from '../../instrumenter/EVENTS.ts';
import { createControls } from './createControls.ts';

it.each([
  ['start', EVENTS.START],
  ['back', EVENTS.BACK],
  ['next', EVENTS.NEXT],
  ['end', EVENTS.END],
  ['rerun', FORCE_REMOUNT],
] as const)('%s emits %s for the story', (control, event) => {
  const emit = vi.fn();
  createControls(emit, 'button--primary')[control]();
  expect(emit).toHaveBeenCalledExactlyOnceWith(event, { storyId: 'button--primary' });
});

it('goto emits the call to go to', () => {
  const emit = vi.fn();
  createControls(emit, 'button--primary').goto('call-1');
  expect(emit).toHaveBeenCalledExactlyOnceWith(EVENTS.GOTO, {
    storyId: 'button--primary',
    callId: 'call-1',
  });
});
