import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { experimental_MockUniversalStore } from 'storybook/internal/core-server';
import { telemetry } from 'storybook/internal/telemetry';
import { clearToolsetRegistry, getToolset } from 'storybook/open-service';
import type { Options } from 'storybook/internal/types';

import { TRIGGER_TEST_RUN_REQUEST, storeOptions } from './constants.ts';
import { runTestRunner, sendStoryIndexToTestRunner } from './node/boot-test-runner.ts';
import { ensureTestRunnerStore } from './node/test-run-responder.ts';
import { experimental_serverChannel, services } from './preset.ts';
import type { StoreEvent, StoreState } from './types.ts';

vi.mock('storybook/internal/telemetry', { spy: true });

vi.mock('./node/boot-test-runner.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./node/boot-test-runner.ts')>()),
  runTestRunner: vi.fn(),
  sendStoryIndexToTestRunner: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('./node/test-run-responder.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./node/test-run-responder.ts')>()),
  ensureTestRunnerStore: vi.fn(),
}));

function makeOptions({ core }: { core?: unknown } = {}): Options {
  return {
    channel: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    presets: {
      apply: async (key: string, fallback?: unknown) => {
        switch (key) {
          case 'storyIndexGenerator':
            return { getIndex: async () => ({ v: 5, entries: {} }), onInvalidated: vi.fn() };
          case 'core':
            return core ?? fallback;
          case 'framework':
            return '@storybook/react-vite';
          default:
            return fallback;
        }
      },
    },
  } as unknown as Options;
}

describe('services preset hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearToolsetRegistry();
  });

  // Consumers resolve the `test` toolset for its descriptions and schemas alone, without a dev
  // server: `storybook tools` in local mode applies `services` but never starts one, and a
  // non-Vite dev server returns from `experimental_serverChannel` before it could register. Both
  // used to hit an unregistered toolset and fail hard.
  it('registers the test toolset without a server channel', async () => {
    await services(undefined, makeOptions());

    expect(getToolset('test').methods.run.description).toBeDefined();
  });

  // The offering and answering surfaces must not drift apart: the same hook that registers the
  // toolset wires the responder that answers its requests, which is what lets `storybook tools
  // test run` work without a dev server.
  it('wires the test-run responder next to the registration for Vite projects', async () => {
    const options = makeOptions({ core: { builder: '@storybook/builder-vite' } });

    await services(undefined, options);

    expect(options.channel.on).toHaveBeenCalledWith(TRIGGER_TEST_RUN_REQUEST, expect.any(Function));
  });
});

describe('experimental_serverChannel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendStoryIndexToTestRunner).mockResolvedValue(undefined);
  });

  it('swallows boot rejections when enabling watch mode so they do not become unhandled rejections', async () => {
    const store = new experimental_MockUniversalStore<StoreState, StoreEvent>(storeOptions);
    vi.mocked(ensureTestRunnerStore).mockResolvedValue(store as never);
    vi.mocked(runTestRunner).mockRejectedValueOnce(new Error('The test runner process crashed'));

    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      await experimental_serverChannel(
        new Channel({}),
        makeOptions({ core: { builder: '@storybook/builder-vite' } })
      );

      store.send({ type: 'TOGGLE_WATCHING', payload: { to: true } });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runTestRunner).toHaveBeenCalledOnce();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('keeps the story file paths of a finished run out of telemetry', async () => {
    const store = new experimental_MockUniversalStore<StoreState, StoreEvent>(storeOptions);
    vi.mocked(ensureTestRunnerStore).mockResolvedValue(store as never);
    vi.mocked(telemetry).mockResolvedValue(undefined);
    await experimental_serverChannel(
      new Channel({}),
      makeOptions({ core: { builder: '@storybook/builder-vite' } })
    );

    store.send({
      type: 'TEST_RUN_COMPLETED',
      payload: {
        ...store.getState().currentRun,
        totalTestCount: 1,
        importPaths: { 'button--primary': './src/Button.stories.tsx' },
      },
    });

    await vi.waitFor(() => expect(telemetry).toHaveBeenCalledWith('addon-test', expect.anything()));
    const payload = vi.mocked(telemetry).mock.lastCall![1] as () => unknown;
    expect(payload()).toMatchObject({ totalTestCount: 1 });
    expect(JSON.stringify(payload())).not.toContain('Button.stories.tsx');
  });
});
