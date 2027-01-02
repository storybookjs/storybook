import { describe, expect, test, vi } from 'vitest';

import { HandledError } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { run } from './run.ts';

const mockAdd = vi.hoisted(() => vi.fn());
const mockSandbox = vi.hoisted(() => vi.fn());
const mockUpgrade = vi.hoisted(() => vi.fn());
const mockTelemetry = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock('../add.ts', () => ({ add: mockAdd }));
vi.mock('../sandbox.ts', () => ({ sandbox: mockSandbox }));
vi.mock('../upgrade.ts', () => ({ upgrade: mockUpgrade }));
vi.mock('storybook/internal/cli', () => ({
  globalSettings: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('storybook/internal/core-server', () => ({
  withTelemetry: (_eventType: string, _options: unknown, command: () => Promise<unknown>) =>
    command(),
}));
vi.mock('storybook/internal/telemetry', () => ({
  addToGlobalContext: vi.fn(),
  telemetry: mockTelemetry,
}));
vi.mock('storybook/internal/node-logger', async (importOriginal) => {
  const actual = await importOriginal<typeof import('storybook/internal/node-logger')>();
  return {
    ...actual,
    logTracker: {
      ...actual.logTracker,
      writeToFile: vi.fn().mockResolvedValue('debug-storybook.log'),
    },
  };
});

describe('run', () => {
  const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

  test.each([
    {
      name: 'add',
      args: ['add', '@storybook/addon-essentials', '--yes'],
      commandFn: mockAdd,
    },
    {
      name: 'sandbox',
      args: ['sandbox'],
      commandFn: mockSandbox,
    },
  ] as const)('$name command exits 1 when its setup fails', async ({ name, args, commandFn }) => {
    commandFn.mockRejectedValueOnce(new Error(`${name} failed`));

    await run(['node', 'storybook', ...args]);

    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  test('upgrade command exits 1 without logging an error it already reported', async () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    mockUpgrade.mockRejectedValueOnce(new HandledError('upgrade failed'));

    await run(['node', 'storybook', 'upgrade', '--yes']);

    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errorSpy).not.toHaveBeenCalledWith(expect.stringContaining('upgrade failed'));
  });

  test('add command does not exit nonzero when it succeeds', async () => {
    mockAdd.mockResolvedValueOnce(undefined);

    await run(['node', 'storybook', 'add', '@storybook/addon-essentials', '--yes']);

    expect(mockAdd).toHaveBeenCalledWith(
      '@storybook/addon-essentials',
      expect.objectContaining({ yes: true })
    );
    expect(exitSpy).not.toHaveBeenCalled();
  });

  test('sandbox command initializes Storybook by default', async () => {
    mockSandbox.mockResolvedValueOnce(undefined);

    await run(['node', 'storybook', 'sandbox']);

    expect(mockSandbox).toHaveBeenCalledWith(expect.objectContaining({ init: true }));
    expect(exitSpy).not.toHaveBeenCalled();
  });

  test('sandbox command skips initialization with --no-init', async () => {
    mockSandbox.mockResolvedValueOnce(undefined);

    await run(['node', 'storybook', 'sandbox', '--no-init']);

    expect(mockSandbox).toHaveBeenCalledWith(expect.objectContaining({ init: false }));
    expect(exitSpy).not.toHaveBeenCalled();
  });
});
