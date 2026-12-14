import type { IndexEntry, Options } from 'storybook/internal/types';

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';
import { addToGlobalContext } from 'storybook/internal/telemetry';

import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';
import { experimental_storyDocsProvider } from './story-docs-preset.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';
import type { WebComponentsFrameworkOptions } from '../types.ts';

vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('storybook/internal/telemetry', () => ({ addToGlobalContext: vi.fn() }));
vi.mock('./story-docs/build-story-docs.ts', { spy: true });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(logger.debug).mockImplementation(() => {});
});

const entry: IndexEntry = {
  id: 'example-card--primary',
  name: 'Primary',
  title: 'Example/Card',
  type: 'story',
  subtype: 'story',
  importPath: './input.stories.ts',
};

// A config dir whose nearest `package.json` is `packageJson`.
const projectWith = (packageJson: Record<string, unknown>): string => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-wc-format-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify(packageJson));
  return dir;
};

const options = (
  frameworkOptions?: WebComponentsFrameworkOptions,
  configDir = projectWith({}),
  { core = {}, disableTelemetry }: { core?: object; disableTelemetry?: boolean } = {}
): Options =>
  ({
    configDir,
    disableTelemetry,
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
            : key === 'core'
              ? (core as T)
              : fallback,
    },
  }) as Options;

describe('experimental_storyDocsProvider', () => {
  it('logs file-level story-docs failures before falling back', async () => {
    vi.mocked(buildStoryDocsPayload).mockRejectedValue(new Error('parse failed'));
    const nextStoryDocs = { extract: vi.fn(async () => ({ id: 'downstream' })) };
    const provider = await experimental_storyDocsProvider(nextStoryDocs as never, options());

    await expect(provider.extract({ entry })).resolves.toEqual({ id: 'downstream' });

    expect(logger.debug).toHaveBeenCalledWith(
      expect.stringContaining(
        'Web Components story snippets are unavailable for ./input.stories.ts'
      )
    );
    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('parse failed'));
  });

  it.each([
    {
      frameworkOptions: undefined,
      packageJson: { dependencies: { lit: '^3.0.0' } },
      expected: 'lit',
      warning: undefined,
    },
    {
      frameworkOptions: undefined,
      packageJson: { devDependencies: { lit: '^3.0.0' } },
      expected: 'lit',
      warning: undefined,
    },
    {
      frameworkOptions: { codeSnippetFormat: 'auto' },
      packageJson: { peerDependencies: { lit: '^3.0.0' } },
      expected: 'lit',
      warning: undefined,
    },
    {
      frameworkOptions: undefined,
      packageJson: { dependencies: { 'lit-html': '^3.0.0' } },
      expected: 'html',
      warning: undefined,
    },
    {
      frameworkOptions: { codeSnippetFormat: 'auto' },
      packageJson: {},
      expected: 'html',
      warning: undefined,
    },
    {
      frameworkOptions: { codeSnippetFormat: 'lit' },
      packageJson: {},
      expected: 'lit',
      warning: undefined,
    },
    {
      frameworkOptions: { codeSnippetFormat: 'html' },
      packageJson: { dependencies: { lit: '^3.0.0' } },
      expected: 'html',
      warning: undefined,
    },
    {
      frameworkOptions: { codeSnippetFormat: 'HTML' },
      packageJson: { dependencies: { lit: '^3.0.0' } },
      expected: 'lit',
      warning:
        "Unknown `framework.options.codeSnippetFormat` \"HTML\": use 'auto', 'lit' or 'html'. Code snippets use 'auto'.",
    },
  ] satisfies {
    frameworkOptions?: Record<string, unknown>;
    packageJson: Record<string, unknown>;
    expected: string;
    warning: string | undefined;
  }[])(
    'builds snippets as $expected for $frameworkOptions and $packageJson',
    async ({ frameworkOptions, packageJson, expected, warning }) => {
      vi.mocked(logger.warn).mockImplementation(() => {});
      vi.mocked(buildStoryDocsPayload).mockResolvedValue({
        id: 'example-card',
        name: 'Card',
        path: './input.stories.ts',
        stories: {},
      });
      const nextStoryDocs = { extract: vi.fn(async () => undefined) };
      const provider = await experimental_storyDocsProvider(
        nextStoryDocs as never,
        options(
          frameworkOptions as WebComponentsFrameworkOptions | undefined,
          projectWith(packageJson)
        )
      );

      await provider.extract({ entry });

      expect(vi.mocked(buildStoryDocsPayload).mock.calls[0]?.[1].codeSnippetFormat).toBe(expected);
      expect(vi.mocked(logger.warn).mock.calls[0]?.[0]).toBe(warning);
      expect(vi.mocked(addToGlobalContext).mock.calls).toEqual([
        ['webComponentsCodeSnippetFormat', expected],
      ]);
    }
  );

  it.each([
    { telemetry: {}, expected: [['webComponentsCodeSnippetFormat', 'lit']] },
    { telemetry: { core: { disableTelemetry: true } }, expected: [] },
    { telemetry: { disableTelemetry: true }, expected: [] },
  ])(
    'reports the resolved format to telemetry with $telemetry',
    async ({ telemetry, expected }) => {
      const nextStoryDocs = { extract: vi.fn(async () => undefined) };
      await experimental_storyDocsProvider(
        nextStoryDocs as never,
        options(undefined, projectWith({ dependencies: { lit: '^3.0.0' } }), telemetry)
      );

      expect(vi.mocked(addToGlobalContext).mock.calls).toEqual(expected);
    }
  );

  it('resolves, warns and reports once per Storybook instance', async () => {
    vi.mocked(logger.warn).mockImplementation(() => {});
    vi.mocked(buildStoryDocsPayload).mockResolvedValue({
      id: 'example-card',
      name: 'Card',
      path: './input.stories.ts',
      stories: {},
    });
    const nextStoryDocs = { extract: vi.fn(async () => undefined) };
    const unknown = options({ codeSnippetFormat: 'HTML' } as never);
    // Core reads the hole printer from one provider and builds snippets with another.
    await experimental_storyDocsProvider(nextStoryDocs as never, unknown);
    const provider = await experimental_storyDocsProvider(nextStoryDocs as never, unknown);

    await provider.extract({ entry });
    await provider.extract({ entry });

    expect(vi.mocked(logger.warn)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(addToGlobalContext)).toHaveBeenCalledTimes(1);
  });
});
