// @vitest-environment node
import type { DocgenPayload, IndexEntry } from 'storybook/internal/types';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildDocgenPayload,
  buildStoryComponentsPayload,
} from './component-docgen/build-docgen.ts';
import { createDocgenProvider } from './docgen-worker.ts';

vi.mock('./component-docgen/build-docgen.ts', { spy: true });

const DOWNSTREAM: DocgenPayload = {
  id: 'button',
  name: 'Downstream',
  path: './Button.stories.svelte',
  description: 'From downstream',
  jsDocTags: {},
};

const entryFor = (importPath: string): IndexEntry => ({
  id: 'button--primary',
  name: 'Primary',
  title: 'Button',
  type: 'story',
  subtype: 'story',
  importPath,
});

describe('createDocgenProvider', () => {
  beforeEach(() => {
    vi.mocked(buildDocgenPayload).mockReset().mockResolvedValue(undefined);
    vi.mocked(buildStoryComponentsPayload).mockReset().mockResolvedValue(undefined);
  });
  it('answers an input that asks for the story components with those alone', async () => {
    const storyComponents = { Button: { argTypes: {} } };
    vi.mocked(buildStoryComponentsPayload).mockResolvedValueOnce({
      id: 'button',
      name: 'Button',
      path: './Button.stories.svelte',
      jsDocTags: {},
      storyComponents,
    });
    const provider = createDocgenProvider()(async () => undefined);

    await expect(
      provider({ entry: entryFor('./Button.stories.svelte'), storyComponents: true })
    ).resolves.toMatchObject({ storyComponents });
    expect(buildDocgenPayload).not.toHaveBeenCalled();
  });
  it.each([
    { importPath: './Button.stories.svelte', extracts: true },
    { importPath: './Button.svelte', extracts: false },
    { importPath: './Button.stories.ts', extracts: true },
    { importPath: './Button.stories.js', extracts: true },
  ])('$importPath is extracted: $extracts', async ({ importPath, extracts }) => {
    const provider = createDocgenProvider()(async () => DOWNSTREAM);

    await expect(provider({ entry: entryFor(importPath) })).resolves.toBe(DOWNSTREAM);
    expect(buildDocgenPayload).toHaveBeenCalledTimes(extracts ? 1 : 0);
  });
  it.each(['./Button.stories.svelte', './Button.stories.ts', './Button.stories.js'])(
    'merges extracted documentation over downstream for %s',
    async (importPath) => {
      const extracted: DocgenPayload = {
        id: 'button',
        name: 'Button',
        path: importPath,
        jsDocTags: {},
        argTypes: { label: { name: 'label', type: { name: 'string' } } },
      };
      vi.mocked(buildDocgenPayload).mockResolvedValueOnce(extracted);
      const provider = createDocgenProvider()(async () => DOWNSTREAM);

      await expect(provider({ entry: entryFor(importPath) })).resolves.toEqual({
        ...DOWNSTREAM,
        ...extracted,
      });
    }
  );
});
