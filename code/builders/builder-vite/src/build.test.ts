import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Channel } from 'storybook/internal/channels';
import { logger } from 'storybook/internal/node-logger';
import type { Presets } from 'storybook/internal/types';

import type { InlineConfig, Plugin } from 'vite';
import { resolveConfig, build as viteBuild } from 'vite';
import { afterEach, expect, it, vi } from 'vitest';

import { build } from './build.ts';
import { JSX_IN_JS_STORY_HINT } from './plugins/jsx-in-js-story-plugin.ts';

vi.mock(import('vite'), async (importOriginal) => ({
  ...(await importOriginal()),
  build: vi.fn(async () => []),
  loadConfigFromFile: vi.fn(async () => null),
}));

it('keeps Vite from copying the public dir, which Storybook copies through staticDirs', async () => {
  await build({
    configType: 'PRODUCTION',
    configDir: '',
    channel: new Channel({}),
    presets: {
      apply: async (key: string, config: unknown) =>
        ({ core: { builder: {} }, viteFinal: config })[key],
    } as Presets,
  });

  expect(viteBuild).toHaveBeenCalledWith(
    expect.objectContaining({
      build: expect.objectContaining({
        copyPublicDir: false,
      }),
    })
  );
});

it("re-asserts Storybook's build options when a user plugin's config hook overrides them", async () => {
  // Mimics @adonisjs/vite, whose `config` hook returns hardcoded build options that would
  // otherwise win Vite's config merge and empty Storybook's output directory mid-build.
  const clobberingPlugin: Plugin = {
    name: 'test:clobber-build-options',
    enforce: 'post',
    config: () => ({
      build: { outDir: 'clobbered', emptyOutDir: true },
    }),
    configEnvironment: () => ({
      build: { outDir: 'clobbered', emptyOutDir: true },
    }),
  };

  await build({
    configType: 'PRODUCTION',
    configDir: '',
    outputDir: 'storybook-static-test',
    channel: new Channel({}),
    presets: {
      apply: async (key: string, config?: InlineConfig) =>
        ({
          core: { builder: {} },
          viteFinal: { ...config, plugins: [...(config?.plugins ?? []), clobberingPlugin] },
        })[key],
    } as Presets,
  });

  const finalConfig = vi.mocked(viteBuild).mock.lastCall?.[0] as InlineConfig;
  const guardPlugins = (finalConfig.plugins ?? []).filter(
    (p): p is Plugin =>
      !!p && !Array.isArray(p) && 'name' in p && p.name === 'storybook:enforce-build-options'
  );

  const resolved = await resolveConfig(
    {
      configFile: false,
      logLevel: 'silent',
      root: process.cwd(),
      build: finalConfig.build,
      plugins: [clobberingPlugin, ...guardPlugins],
    },
    'build'
  );

  const enforced = {
    outDir: 'storybook-static-test',
    emptyOutDir: false,
  };
  expect(resolved.build).toMatchObject(enforced);
  expect(resolved.environments.client.build).toMatchObject(enforced);
});

const runBuild = () =>
  build({
    configType: 'PRODUCTION',
    configDir: '',
    channel: new Channel({}),
    presets: {
      apply: async (key: string, config: unknown) =>
        ({ core: { builder: {} }, viteFinal: config })[key],
    } as Presets,
  });

/** A `.stories.js` file with JSX, and the error that Vite throws for it when its transform runs. */
async function jsxStoryFailure() {
  const dir = await mkdtemp(join(tmpdir(), 'jsx-in-js-build-'));
  const id = join(dir, 'Button.stories.js');
  await writeFile(id, 'export const Primary = { render: () => <button>Hi</button> };\n');
  const error = Object.assign(new Error('The JSX syntax extension is not currently enabled'), {
    id,
    code: 'PLUGIN_ERROR',
  });
  return { dir, error };
}

afterEach(() => {
  vi.restoreAllMocks();
});

it('prints the JSX hint when the build fails because of JSX in a .js story file', async () => {
  // Vite has logged the error before it throws it, so the hint has to be printed on its own.
  const { dir, error } = await jsxStoryFailure();
  const logged = vi.spyOn(logger, 'error').mockImplementation(() => {});
  vi.mocked(viteBuild).mockRejectedValueOnce(error);

  await expect(runBuild()).rejects.toBe(error);

  expect(logged).toHaveBeenCalledWith(JSX_IN_JS_STORY_HINT);
  expect(error.message).toContain(JSX_IN_JS_STORY_HINT);
  await rm(dir, { recursive: true, force: true });
});

it.each([{ errors: {} }, { errors: [null, { id: 123 }] }])(
  'preserves the original build error when its diagnostic metadata is malformed',
  async (metadata) => {
    const error = Object.assign(new Error('something else failed'), metadata);
    const logged = vi.spyOn(logger, 'error').mockImplementation(() => {});
    vi.mocked(viteBuild).mockRejectedValueOnce(error);

    await expect(runBuild()).rejects.toBe(error);
    expect(logged).not.toHaveBeenCalledWith(JSX_IN_JS_STORY_HINT);
  }
);

it('can report a valid nested diagnostic alongside malformed entries', async () => {
  const { dir, error: detail } = await jsxStoryFailure();
  const error = Object.assign(new Error('Build failed'), { errors: [null, detail] });
  const logged = vi.spyOn(logger, 'error').mockImplementation(() => {});
  vi.mocked(viteBuild).mockRejectedValueOnce(error);

  try {
    await expect(runBuild()).rejects.toBe(error);
    expect(logged).toHaveBeenCalledWith(JSX_IN_JS_STORY_HINT);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('does not print the JSX hint for other build failures', async () => {
  const error = new Error('something else failed');
  const logged = vi.spyOn(logger, 'error').mockImplementation(() => {});
  vi.mocked(viteBuild).mockRejectedValueOnce(error);

  await expect(runBuild()).rejects.toBe(error);

  expect(logged).not.toHaveBeenCalledWith(JSX_IN_JS_STORY_HINT);
});
