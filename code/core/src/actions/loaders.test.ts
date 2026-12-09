import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addons } from 'storybook/preview-api';
import { restoreAllMocks, spyOn } from 'storybook/test';

import { EVENT_ID } from './constants.ts';
import { loaders } from './loaders.ts';

vi.mock('storybook/preview-api', () => ({
  addons: {
    getChannel: vi.fn(),
  },
}));

const channel = { emit: vi.fn() };

const emittedActions = () =>
  channel.emit.mock.calls
    .filter(([eventId]) => eventId === EVENT_ID)
    .map(([, actionDisplay]) => actionDisplay.data);

describe('logActionsWhenMockCalled', () => {
  beforeEach(async () => {
    channel.emit.mockClear();
    vi.mocked(addons.getChannel).mockReturnValue(channel as any);
    await loaders[0]({ parameters: {} } as any);
  });

  afterEach(() => {
    restoreAllMocks();
  });

  it('logs a call of a spy on Date.now once', () => {
    spyOn(Date, 'now').mockReturnValue(1780000000000);

    expect(Date.now()).toBe(1780000000000);
    expect(emittedActions()).toEqual([{ name: 'now', args: [] }]);

    Date.now();
    expect(emittedActions()).toHaveLength(2);
  });

  it('logs a call of a spy on Math.random once', () => {
    spyOn(Math, 'random').mockReturnValue(0.5);

    expect(Math.random()).toBe(0.5);
    expect(emittedActions()).toEqual([{ name: 'random', args: [] }]);
  });

  it('still logs calls of other spies', () => {
    const greeter = {
      greet: (name: string) => `hello ${name}`,
    };
    spyOn(greeter, 'greet');

    expect(greeter.greet('storybook')).toBe('hello storybook');
    expect(emittedActions()).toEqual([{ name: 'greet', args: ['storybook'] }]);
  });
});
