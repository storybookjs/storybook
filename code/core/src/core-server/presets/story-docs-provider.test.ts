import type { Options, StoryDocsProvider } from 'storybook/internal/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { IndexEntry, StoryIndex } from '../../types/modules/indexer.ts';
import { Tag } from '../../shared/constants/tags.ts';
import { clearRegistry, getService } from '../../shared/open-service/server.ts';
import { clearToolsetRegistry } from '../../shared/open-service/toolset-registry.ts';
import type { StoryDocsPayload } from '../../shared/open-service/services/story-docs/types.ts';
import { loadManifests } from '../utils/manifests/manifests.ts';
import { services } from './common-preset.ts';

vi.mock('../utils/manifests/manifests.ts', { spy: true });

function makeStoryEntry(id: string): IndexEntry {
  return {
    id,
    name: id.split('--').slice(1).join('--') || 'Default',
    title: 'Button',
    type: 'story',
    subtype: 'story',
    importPath: './button.stories.tsx',
    tags: [Tag.MANIFEST],
  };
}

function makeStoryIndex(entries: IndexEntry[]): StoryIndex {
  return { v: 5, entries: Object.fromEntries(entries.map((entry) => [entry.id, entry])) };
}

function makePayload(): StoryDocsPayload {
  return {
    id: 'button',
    name: 'Button',
    path: './button.stories.tsx',
    stories: {
      'button--primary': { id: 'button--primary', name: 'Primary', snippet: '<Button />' },
    },
  };
}

function optionsWith(provider: unknown): Options {
  const index = makeStoryIndex([makeStoryEntry('button--primary')]);
  return {
    channel: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    presets: {
      apply: async (extension: string, config?: unknown) => {
        switch (extension) {
          case 'features':
            return { docgenServer: true };
          case 'experimental_storyDocsProvider':
            // Emulates presets.apply: a function preset is invoked with the previous chain value.
            return typeof provider === 'function'
              ? (provider as (next: unknown) => unknown)(config)
              : provider;
          case 'storyIndexGenerator':
            return { getIndex: async () => index };
          default:
            return config;
        }
      },
    },
  } as unknown as Options;
}

describe('experimental_storyDocsProvider preset shapes', () => {
  let payload: StoryDocsPayload;
  let extract: ReturnType<typeof vi.fn<StoryDocsProvider['extract']>>;

  beforeEach(() => {
    clearRegistry();
    clearToolsetRegistry();
    vi.stubGlobal('STORYBOOK_SERVICES_LOADED', false);
    payload = makePayload();
    extract = vi.fn<StoryDocsProvider['extract']>(async () => payload);
    vi.mocked(loadManifests).mockResolvedValue({ components: { v: 0, components: {} } });
  });

  it('accepts an old-contract provider that registers a bare extract function', async () => {
    // Old-contract providers yield a bare extract function from the preset, rather than the
    // current { extract } object (the storybook-solidjs-vite@next registration shape).
    await services(
      undefined,
      optionsWith(async () => extract)
    );

    const service = getService('core/story-docs', { internal: true });
    await expect(service.commands.extractStoryDocs({ id: 'button' })).resolves.toEqual(payload);
    expect(extract).toHaveBeenCalledWith({ entry: makeStoryEntry('button--primary') });
  });

  it('keeps accepting the current { extract } provider object', async () => {
    await services(undefined, optionsWith({ extract }));

    const service = getService('core/story-docs', { internal: true });
    await expect(service.commands.extractStoryDocs({ id: 'button' })).resolves.toEqual(payload);
    expect(extract).toHaveBeenCalledWith({ entry: makeStoryEntry('button--primary') });
  });

  it('supports an old-contract provider that chains the previous value through next', async () => {
    // Mirrors the storybook-solidjs-vite@next dist: the preset captures `next` at apply time
    // and calls it as a function at extract time.
    const provider =
      async (next: unknown) => async (input: Parameters<StoryDocsProvider['extract']>[0]) => {
        await (next as (...args: unknown[]) => unknown)(input);
        return payload;
      };

    await services(undefined, optionsWith(provider));

    const service = getService('core/story-docs', { internal: true });
    await expect(service.commands.extractStoryDocs({ id: 'button' })).resolves.toEqual(payload);
  });
});
