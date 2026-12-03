import { beforeEach, describe, expect, test, vi } from 'vitest';

import { getProjectRelativePath } from 'storybook/internal/common';
import { CLI_COLORS } from 'storybook/internal/node-logger';

import { type AutoblockerResult, createBlocker } from './types.ts';
import { processAutoblockerResults } from './utils.ts';

vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

beforeEach(() => {
  vi.mocked(CLI_COLORS.info).mockImplementation((message) => String(message));
  vi.mocked(CLI_COLORS.warning).mockImplementation((message) => String(message));
  vi.mocked(getProjectRelativePath).mockImplementation((path) => path);
});

const blocker = createBlocker({
  id: 'outdated',
  check: async (): Promise<{ name: string }[] | false> => false,
  log: (outdated: { name: string }[]) =>
    outdated.map(({ name }) => ({ title: `${name} is outdated`, message: `Upgrade ${name}.` })),
});

const found = (outdatedBlocker: typeof blocker, names: string[]) =>
  [
    { blocker: outdatedBlocker, result: names.length > 0 && names.map((name) => ({ name })) },
  ] as AutoblockerResult<unknown>[];

describe('processAutoblockerResults', () => {
  test('prints every finding of a blocker that reports several', () => {
    const onError = vi.fn();

    const blocked = processAutoblockerResults(
      [
        {
          configDir: 'apps/web/.storybook',
          autoblockerCheckResults: found(blocker, ['vite', 'next']),
        },
        {
          configDir: 'apps/docs/.storybook',
          autoblockerCheckResults: found(blocker, ['vite']),
        },
      ],
      onError
    );

    expect(blocked).toBe(true);
    const [message] = onError.mock.calls[0];
    expect(message).toContain(
      'vite is outdated\n\nUpgrade vite.\n\nAffected projects: apps/web/.storybook, apps/docs/.storybook'
    );
    expect(message).toContain(
      'next is outdated\n\nUpgrade next.\n\nAffected projects: apps/web/.storybook'
    );
  });

  test('names a project once when two findings share a message', () => {
    const onError = vi.fn();
    const sameMessage = createBlocker({
      id: 'react',
      check: async (): Promise<{ name: string }[] | false> => false,
      log: (outdated: { name: string }[]) =>
        outdated.map(() => ({ title: 'React 18 or newer required', message: 'Upgrade React.' })),
    });

    processAutoblockerResults(
      [
        {
          configDir: '.storybook',
          autoblockerCheckResults: found(sameMessage, ['react', 'react-dom']),
        },
      ],
      onError
    );

    const [message] = onError.mock.calls[0];
    expect(message.match(/React 18 or newer required/g)).toHaveLength(1);
    expect(message).toContain('Affected projects: .storybook\n');
  });

  test('does not block when every blocker passes', () => {
    const onError = vi.fn();

    const blocked = processAutoblockerResults(
      [{ configDir: '.storybook', autoblockerCheckResults: found(blocker, []) }],
      onError
    );

    expect(blocked).toBe(false);
    expect(onError).not.toHaveBeenCalled();
  });
});
