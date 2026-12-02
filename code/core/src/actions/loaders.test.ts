import { beforeEach, describe, expect, it, vi } from 'vitest';

import { onMockCall } from 'storybook/test';

import { action } from './runtime/index.ts';

vi.mock('storybook/test', { spy: true });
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

  it('passes a spy call to action() as separate arguments', async () => {
    const { loaders } = await import('./loaders.ts');
    await loaders[0]({ parameters: {} } as any);

    const [listener] = vi.mocked(onMockCall).mock.calls[0];
    const event = { type: 'click' };
    listener({ getMockName: () => 'onPress' } as any, [event, 2]);

    expect(action).toHaveBeenCalledWith('onPress');
    // One argument per spy argument, not a single array wrapping them all.
    expect(handler).toHaveBeenCalledWith(event, 2);
  });
});
