import { describe, expect, it, vi } from 'vitest';

import { SupportedBuilder } from 'storybook/internal/types';

import type { experimental_MockUniversalStore } from 'storybook/manager-api';

import { STORYBOOK_ADDON_TEST_CHANNEL, storeOptions } from './constants.ts';
import type { StoreEvent, StoreState } from './types.ts';

const mocks = vi.hoisted(() => ({
  register: vi.fn(),
  store: undefined as unknown as experimental_MockUniversalStore<StoreState, StoreEvent>,
}));

vi.mock('storybook/manager-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('storybook/manager-api')>()),
  addons: { register: mocks.register, add: vi.fn() },
}));

vi.mock('#manager-store', async () => {
  const { experimental_MockUniversalStore: MockStore } = await import('storybook/manager-api');
  mocks.store = new MockStore<StoreState, StoreEvent>(storeOptions, vi);
  const statusStore = { onSelect: vi.fn() };
  return {
    store: mocks.store,
    componentTestStatusStore: statusStore,
    a11yStatusStore: statusStore,
  };
});

describe('manager', () => {
  it('re-emits a completed run on the addon channel without its reports', async () => {
    globalThis.STORYBOOK_BUILDER = SupportedBuilder.VITE;
    await import('./manager.tsx');
    const api = { emit: vi.fn() };
    mocks.register.mock.calls[0][1](api);

    const run = {
      ...storeOptions.initialState.currentRun,
      config: { a11y: true },
      reports: { 'story--one': [{ type: 'a11y', status: 'failed', result: { violations: [] } }] },
      a11yReports: { 'story--one': [{ violations: [] }] },
    } as StoreState['currentRun'];
    mocks.store.send({ type: 'TEST_RUN_COMPLETED', payload: run });

    expect(api.emit).toHaveBeenCalledWith(STORYBOOK_ADDON_TEST_CHANNEL, {
      type: 'test-run-completed',
      payload: expect.objectContaining({ config: { a11y: true } }),
    });
    const [, { payload }] = api.emit.mock.calls[0];
    expect(payload).not.toHaveProperty('reports');
    expect(payload).not.toHaveProperty('a11yReports');
  });
});
