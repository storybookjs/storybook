import type { Options } from 'storybook/internal/types';

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalize } from 'pathe';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fs as memfs, vol } from 'memfs';

import { findFilesUp } from 'storybook/internal/common';
import { once } from 'storybook/internal/node-logger';

import * as rootPreset from '../preset.ts';
import * as docgenPreset from './preset.ts';
import { experimental_docgenProvider, experimental_manifests } from './preset.ts';

vi.mock('node:fs', { spy: true });
vi.mock('storybook/internal/common', { spy: true });

beforeEach(() => {
  vi.clearAllMocks();
  vol.reset();
  vi.mocked(findFilesUp).mockReturnValue([]);
  vi.mocked(existsSync).mockImplementation(memfs.existsSync as typeof existsSync);
  vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
});

const optionsWith = (
  features: Record<string, unknown>,
  frameworkOptions: Record<string, unknown> = {}
): Options => {
  const options = {
    configDir: resolve('/workspace/.storybook'),
    presets: {
      apply: async <T>(key: string): Promise<T | undefined> => {
        if (key === 'features') {
          return features as T;
        }
        if (key === 'frameworkOptions') {
          return frameworkOptions as T;
        }
        return undefined;
      },
    },
  } as Options;
  return options;
};

const givenManifestPackage = (): void => {
  vol.fromNestedJSON({
    '/workspace/package.json': JSON.stringify({ customElements: 'dist/custom-elements.json' }),
  });
  vi.mocked(findFilesUp).mockReturnValue(['/workspace/package.json']);
};

describe('renderer preset exports', () => {
  it('re-exports every docgen preset hook from the renderer preset', () => {
    const docgenPresetHooks = Object.keys(docgenPreset).sort();
    const rootPresetDocgenHooks = Object.keys(rootPreset)
      .filter((key) => key in docgenPreset)
      .sort();

    expect(rootPresetDocgenHooks).toEqual(docgenPresetHooks);
  });
});

describe('experimental_docgenProvider', () => {
  it('contributes the docgen worker descriptor', async () => {
    givenManifestPackage();

    expect(await experimental_docgenProvider([], optionsWith({}))).toEqual([
      {
        moduleSpecifier: expect.stringMatching(/docgen-worker\.js$/),
        options: {
          manifestPaths: [resolve('/workspace/dist/custom-elements.json')],
        },
      },
    ]);
  });

  it('passes an explicit manifest path to the worker', async () => {
    vol.fromNestedJSON({
      '/workspace/.storybook/custom-elements.json': JSON.stringify({ modules: [] }),
    });

    expect(
      await experimental_docgenProvider(
        [],
        optionsWith({}, { customElementsManifest: 'custom-elements.json' })
      )
    ).toEqual([
      {
        moduleSpecifier: expect.stringMatching(/docgen-worker\.js$/),
        options: {
          manifestPaths: [resolve('/workspace/.storybook/custom-elements.json')],
        },
      },
    ]);
  });

  it('passes the preview file to the worker', async () => {
    vol.fromNestedJSON({ '/workspace/.storybook/preview.ts': '' });

    expect(await experimental_docgenProvider([], optionsWith({}))).toEqual([
      {
        moduleSpecifier: expect.stringMatching(/docgen-worker\.js$/),
        options: {
          manifestPaths: [],
          // loadPreviewOrConfigFile resolves with pathe, so the expectation must be posix on Windows
          previewFilePath: normalize(resolve('/workspace/.storybook/preview.ts')),
        },
      },
    ]);
  });

  it("warns that 'full' acts as the default", async () => {
    const warn = vi.spyOn(once, 'warn').mockImplementation(() => undefined);
    const options = optionsWith({});
    const { apply } = options.presets;
    options.presets.apply = (async (key: string) =>
      key === 'typescript' ? { docgenTsconfig: 'full' } : apply(key)) as typeof apply;

    await experimental_docgenProvider([], options);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("'full'"));
    warn.mockRestore();
  });
});

describe('experimental_manifests', () => {
  it.each([
    ['docgen server flag off', { componentsManifest: true }, {}],
    ['components manifest flag off', { docgenServer: true }, {}],
    [
      'both flags on',
      { docgenServer: true, componentsManifest: true },
      {
        components: {
          v: 0,
          components: {},
          meta: { docgen: 'custom-elements-manifest', durationMs: 0 },
        },
      },
    ],
  ])('%s', async (_name, features, expected) => {
    const result = await experimental_manifests({}, optionsWith(features) as never);

    expect(result).toEqual(expected);
  });
});
