import { existsSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getProjectRoot,
  getTypeScriptForDocgenError,
  isDocgenServerDisabledInMainConfig,
} from 'storybook/internal/common';
import { deprecate, once } from 'storybook/internal/node-logger';
import { TypeScriptWithoutCompilerApiError } from 'storybook/internal/server-errors';

import type { Options } from 'storybook/internal/types';

import { vueComponentMeta } from './plugins/vue-component-meta.ts';
import { vueDocgen } from './plugins/vue-docgen.ts';
import { templateCompilation } from './plugins/vue-template.ts';
import type { FrameworkOptions } from './types.ts';

// The real plugin factories build a vue-component-meta checker / vue-docgen-api parser, which is
// far too heavy for a preset test. Identify them by name instead.
vi.mock('./plugins/vue-template.ts', { spy: true });
vi.mock('./plugins/vue-component-meta.ts', { spy: true });
vi.mock('./plugins/vue-docgen.ts', { spy: true });

vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('storybook/internal/common', { spy: true });
vi.mock('node:fs', { spy: true });

beforeEach(() => {
  vi.mocked(deprecate).mockImplementation(() => {});
  vi.mocked(once.warn).mockImplementation(() => {});
  vi.mocked(isDocgenServerDisabledInMainConfig).mockResolvedValue(true);
  vi.mocked(templateCompilation).mockResolvedValue({ name: 'template' });
  vi.mocked(vueComponentMeta).mockResolvedValue({ name: 'vue-component-meta' });
  vi.mocked(vueDocgen).mockResolvedValue({ name: 'vue-docgen-api' });
});

const optionsWith = (
  docgen: FrameworkOptions['docgen'],
  features: Record<string, boolean> = {},
  typescript: Record<string, string> = {}
) =>
  ({
    presets: {
      apply: async (key: string) => {
        if (key === 'frameworkOptions') {
          return { docgen };
        }
        if (key === 'typescript') {
          return typescript;
        }
        return key === 'features' ? features : {};
      },
    },
  }) as unknown as Options;

const pluginNames = async (
  docgen: FrameworkOptions['docgen'],
  features?: Record<string, boolean>
) => {
  const { viteFinal } = await import('./preset.ts');
  const config = await viteFinal!({}, optionsWith(docgen, features));
  return (config.plugins ?? []).map((plugin) => (plugin as { name: string }).name);
};

describe('viteFinal', () => {
  it.each([
    ['vue-component-meta' as const, 'vue-component-meta'],
    [undefined, 'vue-docgen-api'],
  ])('adds the %s docgen plugin when the docgen service is off', async (docgen, expected) => {
    expect(await pluginNames(docgen)).toEqual(['template', expected]);
  });

  it('uses vue-docgen-api instead of vue-component-meta when typescript is unusable', async () => {
    vi.mocked(getTypeScriptForDocgenError).mockReturnValueOnce(
      new TypeScriptWithoutCompilerApiError({ version: '7.0.2' })
    );
    expect(await pluginNames('vue-component-meta')).toEqual(['template', 'vue-docgen-api']);
    expect(vueComponentMeta).not.toHaveBeenCalled();
  });

  it.each(['vue-component-meta' as const, 'vue-docgen-api' as const, undefined, false as const])(
    'omits the legacy docgen plugin for docgen: %s when the server is on',
    async (docgen) => {
      expect(await pluginNames(docgen, { docgenServer: true })).toEqual(['template']);
    }
  );

  it('keeps template compilation when docgen is disabled', async () => {
    expect(await pluginNames(false)).toEqual(['template']);
  });

  it('runs no builder docgen and stays quiet in a test build, which turns the server off', async () => {
    const { viteFinal } = await import('./preset.ts');
    const options = {
      ...optionsWith(undefined, { docgenServer: false }),
      build: { test: { disableDocgen: true } },
    } as Options;

    const config = await viteFinal!({}, options);

    expect((config.plugins ?? []).map((plugin) => (plugin as { name: string }).name)).toEqual([
      'template',
    ]);
    expect(vi.mocked(deprecate)).not.toHaveBeenCalled();
  });
});

describe('builder docgen deprecation', () => {
  it.each([undefined, true as const, 'vue-docgen-api' as const, 'vue-component-meta' as const])(
    'warns for docgen: %s',
    async (docgen) => {
      await pluginNames(docgen);
      expect(vi.mocked(deprecate).mock.calls.map(([message]) => message)).toMatchInlineSnapshot(`
        [
          "Builder docgen (the \`docgen\` option of \`@storybook/vue3-vite\`, with \`vue-docgen-api\` or \`vue-component-meta\`) is deprecated and will be removed in Storybook 12. It runs because your Storybook main config sets \`features.docgenServer: false\`. Remove that setting to use server-side docgen.",
        ]
      `);
    }
  );

  it.each([
    [false as const, {}],
    [undefined, { docgenServer: true }],
  ])('stays quiet for docgen: %s with features %o', async (docgen, features) => {
    await pluginNames(docgen, features);
    expect(vi.mocked(deprecate)).not.toHaveBeenCalled();
  });

  describe('when the main config does not set docgenServer', () => {
    beforeEach(() => {
      vi.mocked(isDocgenServerDisabledInMainConfig).mockResolvedValue(false);
    });

    it('runs builder docgen without the deprecation', async () => {
      await expect(pluginNames(undefined)).resolves.toContain('vue-docgen-api');
      expect(vi.mocked(deprecate)).not.toHaveBeenCalled();
    });
  });
});

describe('typescript', () => {
  const docgenTsconfig = async (
    docgen: FrameworkOptions['docgen'],
    typescript: Record<string, string> = {},
    features: Record<string, boolean> = { docgenServer: true }
  ) => {
    const { typescript: preset } = await import('./preset.ts');
    const result = await (preset as Function)(typescript, optionsWith(docgen, features));
    return result?.docgenTsconfig;
  };

  beforeEach(() => {
    vi.mocked(getProjectRoot).mockReturnValue('/project');
    vi.mocked(existsSync).mockReturnValue(true);
  });

  it('sets typescript.docgenTsconfig from docgen.tsconfig, from the project root', async () => {
    expect(
      await docgenTsconfig({ plugin: 'vue-component-meta', tsconfig: 'tsconfig.docgen.json' })
    ).toBe('/project/tsconfig.docgen.json');
  });

  it('keeps a typescript.docgenTsconfig the main config sets', async () => {
    expect(
      await docgenTsconfig(
        { plugin: 'vue-component-meta', tsconfig: 'tsconfig.docgen.json' },
        { docgenTsconfig: '../tsconfig.other.json' }
      )
    ).toBe('../tsconfig.other.json');
  });

  it("keeps 'stories-only' and warns that docgen.tsconfig is ignored", async () => {
    expect(
      await docgenTsconfig(
        { plugin: 'vue-component-meta', tsconfig: 'tsconfig.docgen.json' },
        { docgenTsconfig: 'stories-only' }
      )
    ).toBe('stories-only');
    expect(vi.mocked(once.warn)).toHaveBeenCalledWith(
      expect.stringContaining('framework.options.docgen.tsconfig')
    );
  });

  it('warns and leaves it unset when docgen.tsconfig does not exist', async () => {
    vi.mocked(existsSync).mockReturnValue(false);

    expect(
      await docgenTsconfig({ plugin: 'vue-component-meta', tsconfig: 'tsconfig.missing.json' })
    ).toBeUndefined();
    expect(vi.mocked(once.warn)).toHaveBeenCalledWith(
      expect.stringContaining('/project/tsconfig.missing.json')
    );
  });

  it('leaves it unset and stays quiet when builder docgen reads docgen.tsconfig', async () => {
    vi.mocked(existsSync).mockReturnValue(false);

    expect(
      await docgenTsconfig(
        { plugin: 'vue-component-meta', tsconfig: 'tsconfig.missing.json' },
        {},
        { docgenServer: false }
      )
    ).toBeUndefined();
    expect(vi.mocked(once.warn)).not.toHaveBeenCalled();
  });

  it.each([undefined, false as const, 'vue-component-meta' as const])(
    'leaves it unset for docgen: %s',
    async (docgen) => {
      expect(await docgenTsconfig(docgen)).toBeUndefined();
    }
  );
});
