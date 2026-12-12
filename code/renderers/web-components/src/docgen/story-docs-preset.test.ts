import type { IndexEntry, Options } from 'storybook/internal/types';

import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';
import { experimental_storyDocsProvider } from './story-docs-preset.ts';
import { DOCGEN_WORKER_SPECIFIER } from './worker-specifier.ts';
import type { WebComponentsFrameworkOptions } from '../types.ts';

vi.mock('storybook/internal/node-logger', { spy: true });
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

const options = (frameworkOptions?: WebComponentsFrameworkOptions): Options =>
  ({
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
    { frameworkOptions: undefined, expected: 'lit', warning: undefined },
    { frameworkOptions: { codeSnippetFormat: 'lit' }, expected: 'lit', warning: undefined },
    { frameworkOptions: { codeSnippetFormat: 'html' }, expected: 'html', warning: undefined },
    {
      frameworkOptions: { codeSnippetFormat: 'HTML' },
      expected: 'lit',
      warning:
        "Unknown `framework.options.codeSnippetFormat` \"HTML\": use 'lit' or 'html'. Code snippets print as 'lit'.",
    },
  ] satisfies {
    frameworkOptions?: Record<string, unknown>;
    expected: string;
    warning: string | undefined;
  }[])(
    'builds snippets in the format of $frameworkOptions',
    async ({ frameworkOptions, expected, warning }) => {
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
        options(frameworkOptions as WebComponentsFrameworkOptions | undefined)
      );

      await provider.extract({ entry });

      expect(vi.mocked(buildStoryDocsPayload).mock.calls[0]?.[1].codeSnippetFormat).toBe(expected);
      expect(vi.mocked(logger.warn).mock.calls[0]?.[0]).toBe(warning);
    }
  );

  it('warns about an unknown format once, and only where it builds snippets', async () => {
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
  });
});
