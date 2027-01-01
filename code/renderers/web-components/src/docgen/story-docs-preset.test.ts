import type { IndexEntry, Options } from 'storybook/internal/types';

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findFilesUp, forEachInput, forOneInput } from 'storybook/internal/common';
import { logger, once } from 'storybook/internal/node-logger';
import { addToGlobalContext } from 'storybook/internal/telemetry';

import { fs as memfs, vol } from 'memfs';

import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';
import { experimental_storyDocsProvider } from './story-docs-preset.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';
import type { WebComponentsFrameworkOptions } from '../types.ts';

vi.mock('node:fs', { spy: true });
vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('storybook/internal/telemetry', () => ({ addToGlobalContext: vi.fn() }));
vi.mock('./story-docs/build-story-docs.ts', { spy: true });

const PACKAGE_JSON = '/project/package.json';

beforeEach(() => {
  vi.clearAllMocks();
  vol.reset();
  once.clear();
  vi.mocked(logger.debug).mockImplementation(() => {});
  vi.mocked(logger.warn).mockImplementation(() => {});
  vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
  vi.mocked(findFilesUp).mockImplementation(() =>
    memfs.existsSync(PACKAGE_JSON) ? [PACKAGE_JSON] : []
  );
});

const entry: IndexEntry = {
  id: 'example-card--primary',
  name: 'Primary',
  title: 'Example/Card',
  type: 'story',
  subtype: 'story',
  importPath: './input.stories.ts',
};

const options = (frameworkOptions?: WebComponentsFrameworkOptions): Options =>
  ({
    configDir: '/project/.storybook',
    presets: {
      apply: async <T>(key: string, fallback: T): Promise<T> =>
        key === 'experimental_docgenProvider'
          ? ([
              {
                moduleSpecifier: fileURLToPath(import.meta.resolve(DOCGEN_WORKER_SPECIFIER)),
              },
            ] as T)
          : key === 'frameworkOptions'
            ? (frameworkOptions as T)
            : fallback,
    },
  }) as Options;

describe('experimental_storyDocsProvider', () => {
  it('logs file-level story-docs failures before falling back', async () => {
    vi.mocked(buildStoryDocsPayload).mockRejectedValue(new Error('parse failed'));
    const nextStoryDocs = { extract: vi.fn(forEachInput(async () => ({ id: 'downstream' }))) };
    const provider = await experimental_storyDocsProvider(nextStoryDocs as never, options());

    await expect(forOneInput(provider.extract)({ entry })).resolves.toEqual({ id: 'downstream' });

    expect(logger.debug).toHaveBeenCalledWith(
      expect.stringContaining(
        'Web Components story snippets are unavailable for ./input.stories.ts'
      )
    );
    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('parse failed'));
  });

  const UNKNOWN_FORMAT_WARNING =
    "Unknown `framework.options.codeSnippetFormat` \"HTML\": use 'auto', 'lit' or 'html'. Code snippets use 'auto'.";

  it.each<{
    frameworkOptions?: Record<string, unknown>;
    packageJson?: string;
    expected: string;
    warning?: string;
  }>([
    { packageJson: '{"dependencies":{"lit":"^3.0.0"}}', expected: 'lit' },
    { packageJson: '{"peerDependencies":{"lit":"^3.0.0"}}', expected: 'lit' },
    { packageJson: '{"dependencies":{"lit-html":"^3.0.0"}}', expected: 'html' },
    { packageJson: '{"dependencies":', expected: 'html' },
    { expected: 'html' },
    { frameworkOptions: { codeSnippetFormat: 'auto' }, packageJson: '{}', expected: 'html' },
    { frameworkOptions: { codeSnippetFormat: 'lit' }, packageJson: '{}', expected: 'lit' },
    {
      frameworkOptions: { codeSnippetFormat: 'html' },
      packageJson: '{"devDependencies":{"lit":"^3.0.0"}}',
      expected: 'html',
    },
    {
      frameworkOptions: { codeSnippetFormat: 'HTML' },
      packageJson: '{"dependencies":{"lit":"^3.0.0"}}',
      expected: 'lit',
      warning: UNKNOWN_FORMAT_WARNING,
    },
  ])(
    'builds and reports $expected for $frameworkOptions and $packageJson',
    async ({ frameworkOptions, packageJson, expected, warning }) => {
      if (packageJson !== undefined) {
        vol.fromJSON({ [PACKAGE_JSON]: packageJson });
      }
      vi.mocked(buildStoryDocsPayload).mockResolvedValue({
        id: 'example-card',
        name: 'Card',
        path: './input.stories.ts',
        stories: {},
      });
      const nextStoryDocs = { extract: vi.fn(forEachInput(async () => undefined)) };
      const provider = await experimental_storyDocsProvider(
        nextStoryDocs as never,
        options(frameworkOptions as WebComponentsFrameworkOptions | undefined)
      );

      await provider.extract([{ entry }]);

      expect(vi.mocked(buildStoryDocsPayload).mock.calls[0]?.[1].codeSnippetFormat).toBe(expected);
      expect(vi.mocked(addToGlobalContext).mock.calls).toEqual([
        ['webComponentsCodeSnippetFormat', expected],
      ]);
      expect(vi.mocked(logger.warn).mock.calls[0]?.[0]).toBe(warning);
    }
  );

  it('warns about an unknown format once', async () => {
    const nextStoryDocs = { extract: vi.fn(forEachInput(async () => undefined)) };
    // Core reads the hole printer from one provider and builds snippets with another.
    await experimental_storyDocsProvider(
      nextStoryDocs as never,
      options({ codeSnippetFormat: 'HTML' } as never)
    );
    await experimental_storyDocsProvider(
      nextStoryDocs as never,
      options({ codeSnippetFormat: 'HTML' } as never)
    );

    expect(vi.mocked(logger.warn).mock.calls).toEqual([[UNKNOWN_FORMAT_WARNING]]);
  });
});
