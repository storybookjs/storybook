import { beforeEach, describe, expect, it, vi } from 'vitest';

import { onMockCall } from 'storybook/test';

import { action } from './runtime/index.ts';

// `storybook/test` re-exports chai's `expect`, which `{ spy: true }` cannot automock.
vi.mock('storybook/test', () => ({ onMockCall: vi.fn() }));
vi.mock('./runtime/index.ts', { spy: true });

const handler = vi.fn();

describe('logActionsWhenMockCalled', () => {
  beforeEach(() => {
    vi.resetModules();
    handler.mockReset();
    vi.mocked(onMockCall).mockReset();
    vi.mocked(action).mockReset();
    vi.mocked(action).mockReturnValue(handler);
  });

  const getListener = async () => {
    const { loaders } = await import('./loaders.ts');
    await loaders[0]({ parameters: {} } as any);
    return vi.mocked(onMockCall).mock.calls[0][0];
  };

  it('passes a single spy argument to action() unwrapped', async () => {
    const listener = await getListener();
    const event = { type: 'click' };
    listener(vi.fn().mockName('onPress'), [event]);

    expect(action).toHaveBeenCalledWith('onPress');
    expect(handler).toHaveBeenCalledWith(event);
  });

  it('passes multiple spy arguments to action() as separate arguments', async () => {
    const listener = await getListener();
    const event = { type: 'click' };
    listener(vi.fn().mockName('onPress'), [event, 2]);

    expect(handler).toHaveBeenCalledWith(event, 2);
  });
});
