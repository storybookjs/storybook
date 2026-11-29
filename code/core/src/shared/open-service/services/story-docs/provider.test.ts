import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import type { Options } from '../../../../types/modules/core-common.ts';
import type { IndexEntry } from '../../../../types/modules/indexer.ts';
import {
  createWorkerGatedStoryDocsProvider,
  createStoryDocsProviderSeed,
  normalizeStoryDocsProvider,
} from './provider.ts';
import type { StoryDocsPayload, StoryDocsProvider, StoryDocsProviderInput } from './types.ts';

vi.mock('storybook/internal/node-logger', { spy: true });

// A legacy framework export: a function receiving the next link and returning a bare extract
// function that calls `next(input)` and falls back to it, the shape Storybook 10 presets used.
const legacyPreset =
  (build: (input: StoryDocsProviderInput) => Promise<StoryDocsPayload | undefined>) =>
  async (next: unknown): Promise<StoryDocsProvider['extract']> =>
  async (input) => {
    const ours = await build(input);
    const downstream = await (
      next as (i: StoryDocsProviderInput) => Promise<StoryDocsPayload | undefined>
    )(input);
    return ours ? { ...downstream, ...ours } : downstream;
  };

const WORKER = '/renderer/dist/docgen-worker.js';

const DOWNSTREAM: StoryDocsPayload = {
  id: 'button',
  name: 'Button',
  path: './Button.stories.ts',
  import: "import { Button } from './Button';",
  stories: {},
};

const OURS: StoryDocsPayload = {
  id: 'button',
  name: 'Button',
  path: './Button.stories.ts',
  stories: { 'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<x-button>' } },
};

const entryFor = (importPath: string): IndexEntry => ({
  id: 'button--primary',
  name: 'Primary',
  title: 'Button',
  type: 'story',
  subtype: 'story',
  importPath,
});

const optionsWith = (workers: string[]): Options =>
  ({
    presets: {
      apply: async <T>(key: string, fallback: T): Promise<T> =>
        key === 'experimental_docgenProvider'
          ? (workers.map((moduleSpecifier) => ({ moduleSpecifier })) as T)
          : fallback,
    },
  }) as Options;

beforeEach(() => {
  vi.mocked(logger.debug).mockImplementation(() => {});
  vi.mocked(logger.warn).mockImplementation(() => {});
});

describe('normalizeStoryDocsProvider', () => {
  it('wraps a legacy bare extract function and warns about the deprecated shape', () => {
    const extract = async () => DOWNSTREAM;

    expect(normalizeStoryDocsProvider(extract)).toEqual({ extract });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('passes the current object shape through unchanged', () => {
    const provider: StoryDocsProvider = { extract: async () => DOWNSTREAM, printHole: '/x.js' };

    expect(normalizeStoryDocsProvider(provider)).toBe(provider);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('passes undefined through for the callers to fall back to noStoryDocs', () => {
    expect(normalizeStoryDocsProvider(undefined)).toBeUndefined();
  });

  it('keeps an intentionally callable chain link intact, printHole included', () => {
    // A callable chain link (seed or worker-gated provider) carries the current fields as own
    // properties; wrapping it as a bare legacy extract would drop `printHole`.
    const link = createStoryDocsProviderSeed({
      extract: async () => DOWNSTREAM,
      printHole: '/x.js',
    });

    expect(normalizeStoryDocsProvider(link)).toBe(link);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe('createStoryDocsProviderSeed', () => {
  it('is callable as the bare extract function the legacy contract hands to presets', async () => {
    const extract = vi.fn(async () => DOWNSTREAM);
    const seed = createStoryDocsProviderSeed({ extract });

    await expect(seed({ entry: entryFor('./Button.stories.ts') })).resolves.toBe(DOWNSTREAM);
    expect(extract).toHaveBeenCalledWith({ entry: entryFor('./Button.stories.ts') });
  });

  it('carries the provider fields, readable and spreadable, for the current contract', () => {
    const seed = createStoryDocsProviderSeed({
      extract: async () => DOWNSTREAM,
      printHole: '/x.js',
    });

    expect(seed.printHole).toBe('/x.js');
    expect(typeof seed.extract).toBe('function');
    // A current-shape preset spreads the next provider into its result.
    expect({ ...seed, extract: async () => DOWNSTREAM }).toEqual({
      extract: expect.any(Function),
      printHole: '/x.js',
    });
  });
});

describe('createWorkerGatedStoryDocsProvider', () => {
  it('returns the next provider unchanged when its docgen worker is not registered', async () => {
    const next = { extract: vi.fn(async () => DOWNSTREAM) };
    const preset = createWorkerGatedStoryDocsProvider({
      label: 'Test',
      docgenWorker: WORKER,
      build: async () => OURS,
    });

    await expect(preset(next, optionsWith(['/other/docgen-worker.js']))).resolves.toBe(next);
  });

  it.each<{
    name: string;
    importPath: string;
    storyFileTest?: RegExp;
    build: (input: StoryDocsProviderInput) => Promise<StoryDocsPayload | undefined>;
    expected: StoryDocsPayload;
  }>([
    {
      name: 'merges its payload over the next provider',
      importPath: './Button.stories.ts',
      build: async () => OURS,
      expected: { ...OURS, import: DOWNSTREAM.import },
    },
    {
      name: 'hands the story on when the build returns nothing',
      importPath: './Button.stories.ts',
      build: async () => undefined,
      expected: DOWNSTREAM,
    },
    {
      name: 'hands the story on when the file is not a CSF story file',
      importPath: './Button.mdx',
      build: async () => OURS,
      expected: DOWNSTREAM,
    },
    {
      name: 'uses a renderer-specific story file pattern',
      importPath: './Button.stories.svelte',
      storyFileTest: /\.stories\.svelte$/,
      build: async () => OURS,
      expected: { ...OURS, import: DOWNSTREAM.import },
    },
  ])('$name', async ({ importPath, storyFileTest, build, expected }) => {
    const preset = createWorkerGatedStoryDocsProvider({
      label: 'Test',
      docgenWorker: WORKER,
      storyFileTest,
      build,
    });
    const provider = await preset({ extract: async () => DOWNSTREAM }, optionsWith([WORKER]));

    await expect(provider.extract({ entry: entryFor(importPath) })).resolves.toEqual(expected);
  });

  it("sets its hole printer, and keeps the next provider's when its docgen worker is not registered", async () => {
    const preset = createWorkerGatedStoryDocsProvider({
      label: 'Test',
      docgenWorker: WORKER,
      build: async () => OURS,
      printHole: '/test/register-print-hole.js',
    });
    const next = { extract: async () => DOWNSTREAM, printHole: '/next/register-print-hole.js' };

    expect((await preset(next, optionsWith([WORKER]))).printHole).toBe(
      '/test/register-print-hole.js'
    );
    expect((await preset(next, optionsWith([]))).printHole).toBe('/next/register-print-hole.js');
  });

  it('logs a story file it cannot read and hands it to the next provider', async () => {
    const preset = createWorkerGatedStoryDocsProvider({
      label: 'Test',
      docgenWorker: WORKER,
      build: async () => {
        throw new Error('parse failed');
      },
    });
    const provider = await preset({ extract: async () => DOWNSTREAM }, optionsWith([WORKER]));

    await expect(provider.extract({ entry: entryFor('./Button.stories.ts') })).resolves.toBe(
      DOWNSTREAM
    );
    expect(logger.debug).toHaveBeenCalledWith(
      'Test story snippets are unavailable for ./Button.stories.ts: parse failed'
    );
  });

  it('keeps its link callable for a legacy preset later in the chain', async () => {
    const gated = await createWorkerGatedStoryDocsProvider({
      label: 'Test',
      docgenWorker: WORKER,
      build: async () => OURS,
    })(createStoryDocsProviderSeed({ extract: async () => DOWNSTREAM }), optionsWith([WORKER]));
    // Core presets run before framework presets, so the legacy export receives the gated link.
    const extract = await legacyPreset(async () => undefined)(gated);

    // The legacy preset builds nothing and hands the story on to the gated link, which merges
    // its payload over the seed's: the mixed chain resolves without a `next is not a function`
    // crash.
    await expect(extract({ entry: entryFor('./Button.stories.ts') })).resolves.toEqual({
      ...OURS,
      import: DOWNSTREAM.import,
    });
  });
});
