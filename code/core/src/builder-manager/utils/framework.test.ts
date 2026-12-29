import type { CoreConfig, Options } from 'storybook/internal/types';

import { describe, expect, it, vi } from 'vitest';

import { buildFrameworkGlobalsFromOptions } from './framework.ts';

vi.mock('storybook/internal/common', async (importOriginal) => ({
  ...(await importOriginal<typeof import('storybook/internal/common')>()),
  getFrameworkName: vi.fn(() => '@storybook/react-vite'),
}));

describe('buildFrameworkGlobalsFromOptions', () => {
  it.each([
    { enabled: true, projects: ['app'], sharedGlobals: ['theme'], expected: ['theme'] },
    { enabled: true, projects: ['app'], sharedGlobals: undefined, expected: [] },
    { enabled: false, projects: ['app'], sharedGlobals: ['theme'], expected: undefined },
    { enabled: true, projects: [], sharedGlobals: ['theme'], expected: undefined },
  ])(
    'configures sharing only in an enabled workspace ($enabled, $projects, $sharedGlobals)',
    async ({ enabled, projects, sharedGlobals, expected }) => {
      const presets: Record<string, unknown> = { core: {}, projects, sharedGlobals };
      const options = {
        workspaceOnly: true,
        configType: 'DEVELOPMENT',
        features: { experimental_federation: enabled },
        presets: { apply: async (key: string) => presets[key] },
      } as unknown as Options;
      const globals = await buildFrameworkGlobalsFromOptions(options);
      expect(globals.STORYBOOK_SHARED_GLOBALS).toEqual(expected);
      expect(globals.STORYBOOK_PROJECTS_URL).toBe(
        expected ? './__federation/projects.json' : undefined
      );
    }
  );

  it('keeps the manager channel without renderer globals in a workspace', async () => {
    const options = {
      workspaceOnly: true,
      configType: 'DEVELOPMENT',
      presets: {
        apply: async (key: string) =>
          key === 'core' ? { channelOptions: { wsToken: 'token' } } : undefined,
      },
    } as unknown as Options;
    const globals = await buildFrameworkGlobalsFromOptions(options);
    expect(globals.STORYBOOK_WORKSPACE_ONLY).toBe(true);
    expect(globals.CHANNEL_OPTIONS.wsToken).toBe('token');
    expect(globals).not.toHaveProperty('STORYBOOK_FRAMEWORK');
    expect(globals).not.toHaveProperty('STORYBOOK_RENDERER');
    expect(globals).not.toHaveProperty('STORYBOOK_BUILDER');
  });
  it.each([
    {
      name: 'includes a configured channel path',
      input: { wsToken: 't', wsPath: '/_nuxt/storybook-server-channel' },
      expected: '/_nuxt/storybook-server-channel',
    },
    {
      name: 'omits the channel path when unset',
      input: { wsToken: 't' },
      expected: undefined,
    },
  ])('$name', async ({ input, expected }) => {
    const options = {
      configType: 'DEVELOPMENT',
      presets: {
        apply: vi.fn(async (name: string): Promise<CoreConfig | undefined> =>
          name === 'core'
            ? { builder: '@storybook/builder-vite', channelOptions: input }
            : undefined
        ),
      },
    } as unknown as Options;

    const globals = await buildFrameworkGlobalsFromOptions(options);

    if (expected) {
      expect(globals.CHANNEL_OPTIONS).toMatchInlineSnapshot(`
        {
          "wsPath": "/_nuxt/storybook-server-channel",
          "wsToken": "t",
        }
      `);
    } else {
      expect(globals.CHANNEL_OPTIONS).toMatchInlineSnapshot(`
        {
          "wsToken": "t",
        }
      `);
    }
    expect('wsPath' in globals.CHANNEL_OPTIONS).toBe(expected !== undefined);
  });
});
