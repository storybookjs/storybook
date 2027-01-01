import { describe, expect, it, vi } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { managerHead } from './common-preset.ts';

const MANAGER_HEAD_HTML = '<meta content="%STORYBOOK_SECRET%">';

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  existsSync: () => true,
}));

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
  readFile: async () => MANAGER_HEAD_HTML,
}));

const optionsWithEnv = (env: Record<string, string>) =>
  ({
    configDir: '/project/.storybook',
    presets: { apply: async () => env },
  }) as unknown as Options;

describe('managerHead', () => {
  it('writes an environment value that contains $ patterns verbatim', async () => {
    await expect(
      managerHead(undefined, optionsWithEnv({ STORYBOOK_SECRET: "a$$b$&c$`d$'e" }))
    ).resolves.toBe('<meta content="a$$b$&c$`d$\'e">');
  });

  it('replaces a placeholder with a plain value', async () => {
    await expect(
      managerHead(undefined, optionsWithEnv({ STORYBOOK_SECRET: 'harmless' }))
    ).resolves.toBe('<meta content="harmless">');
  });
});
