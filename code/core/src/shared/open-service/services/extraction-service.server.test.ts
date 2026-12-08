import { afterEach, describe, expect, it, vi } from 'vitest';

import type { IndexEntry } from '../../../types/modules/indexer.ts';
import { clearRegistry } from '../server.ts';
import { type ExtractionInput, registerExtractionService } from './extraction-service.server.ts';
import { storyDocsServiceDef } from './story-docs/definition.ts';
import {
  makeGetIndex,
  makeStoryDocsPayload,
  makeStoryEntry,
} from './story-docs/story-docs.test-helpers.ts';

afterEach(() => {
  clearRegistry();
});

const register = (
  provider: (input: ExtractionInput) => Promise<ReturnType<typeof makeStoryDocsPayload>>,
  options: { reuseStored?: () => boolean } = {}
) =>
  registerExtractionService(storyDocsServiceDef, {
    getIndex: makeGetIndex([
      makeStoryEntry('button--primary', 'Button'),
      makeStoryEntry('button--secondary', 'Button'),
      makeStoryEntry('card--primary', 'Card'),
    ]),
    provider,
    queryName: 'storyDocs',
    extractCommand: 'extractStoryDocs',
    extractAll: {
      command: 'extractAllStoryDocs',
      buildErrorPayload: ({ id, entry, error }) => ({
        id,
        name: entry.title,
        path: entry.importPath,
        stories: {},
        error,
      }),
    },
    toQueryInput: (id) => ({ id, scope: 'all' as const }),
    ...options,
  });

describe('the inputs every extraction of one story index shares', () => {
  it('cannot be changed by a provider', async () => {
    const seen: string[][] = [];
    const service = register(async ({ storyEntries }) => {
      seen.push(storyEntries.map(({ id }) => id));
      try {
        (storyEntries as IndexEntry[]).reverse();
      } catch {}
      return makeStoryDocsPayload();
    });

    await service.commands.extractStoryDocs({ id: 'button' });
    await service.commands.extractStoryDocs({ id: 'button' });

    expect(seen).toEqual([
      ['button--primary', 'button--secondary'],
      ['button--primary', 'button--secondary'],
    ]);
  });

  it('still hold a component that a bulk extraction reused', async () => {
    const provider = vi.fn(async () => makeStoryDocsPayload());
    const service = register(provider, { reuseStored: () => true });

    await service.commands.extractStoryDocs({ id: 'button' });
    await service.commands.extractAllStoryDocs(undefined);

    await expect(service.commands.extractStoryDocs({ id: 'button' })).resolves.toEqual(
      makeStoryDocsPayload()
    );
    expect(provider).toHaveBeenCalledTimes(3);
  });
});
