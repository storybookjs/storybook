import { beforeEach, describe, expect, it, vi } from 'vitest';

const onMockCall = vi.hoisted(() => vi.fn());
const action = vi.hoisted(() => vi.fn());

vi.mock('storybook/test', () => ({ onMockCall }));
vi.mock('./runtime/index.ts', () => ({ action }));

describe('logActionsWhenMockCalled', () => {
  beforeEach(() => {
    vi.resetModules();
    onMockCall.mockReset();
    action.mockReset();
  });

  it('passes a spy call to action() as separate arguments', async () => {
    const handler = vi.fn();
    action.mockReturnValue(handler);
    const { loaders } = await import('./loaders.ts');

    await loaders[0]({ parameters: {} } as any);
    const [listener] = onMockCall.mock.calls[0];
    const event = { type: 'click' };
    listener({ getMockName: () => 'onPress' }, [event, 2]);

    expect(action).toHaveBeenCalledWith('onPress');
    // One argument per spy argument, not a single array wrapping them all.
    expect(handler).toHaveBeenCalledWith(event, 2);
  });
});
