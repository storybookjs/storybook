import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addons } from 'storybook/preview-api';
import { restoreAllMocks, spyOn } from 'storybook/test';

import { EVENT_ID } from './constants.ts';
import { loaders } from './loaders.ts';

vi.mock('storybook/preview-api', { spy: true });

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
    expect(emittedActions()).toEqual([{ name: 'now', args: undefined }]);

    Date.now();
    expect(emittedActions()).toHaveLength(2);
  });

  it('logs a call of a spy on Math.random once', () => {
    spyOn(Math, 'random').mockReturnValue(0.5);

    expect(Math.random()).toBe(0.5);
    expect(emittedActions()).toEqual([{ name: 'random', args: undefined }]);
  });

  it('still logs calls of other spies', () => {
    const greeter = {
      greet: (name: string) => `hello ${name}`,
    };
    spyOn(greeter, 'greet');

    expect(greeter.greet('storybook')).toBe('hello storybook');
    expect(emittedActions()).toEqual([{ name: 'greet', args: 'storybook' }]);
  });

  it('logs multiple arguments of a spy as separate arguments', () => {
    const calculator = { add: (a: number, b: number) => a + b };
    spyOn(calculator, 'add');

    calculator.add(1, 2);
    expect(emittedActions()).toEqual([{ name: 'add', args: [1, 2] }]);
  });

  it('does not send the window of a React event passed to a spy', () => {
    class Window {
      secret = 'whole window';
    }
    class SyntheticEvent {
      type = 'click';
      view = new Window();
      persist() {}
    }
    const button = { onClick: (_event: SyntheticEvent) => {} };
    spyOn(button, 'onClick');

    button.onClick(new SyntheticEvent());

    const [{ name, args }] = emittedActions();
    expect(name).toBe('onClick');
    expect(args.type).toBe('click');
    expect(args.view).not.toHaveProperty('secret');
  });
});
