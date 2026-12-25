import { afterEach, describe, expect, it, vi } from 'vitest';

import { OpenServiceDocgenMissingComponentError } from '../../../../server-errors.ts';
import { clearRegistry } from '../../server.ts';
import {
  type StoryDocsProviderForOneInput as StoryDocsProvider,
  makeGetIndex,
  makeStoryDocsPayload,
  makeStoryEntry,
  registerStoryDocsServiceForEachInput as registerStoryDocsService,
} from './story-docs.test-helpers.ts';
import type { StoryDocsPayload } from './types.ts';

afterEach(() => {
  clearRegistry();
});

describe('a component that leaves the index while it is extracted', () => {
  it.each([
    {
      change: 'its story file is deleted',
      nextEntries: [makeStoryEntry('card--primary', 'Card')],
    },
    {
      change: 'its title is renamed',
      nextEntries: [
        { ...makeStoryEntry('buttons--primary', 'Buttons'), importPath: './button.stories.tsx' },
      ],
    },
  ])('gets no payload when $change', async ({ nextEntries }) => {
    let getIndex = makeGetIndex([makeStoryEntry('button--primary', 'Button')]);
    const extraction = Promise.withResolvers<StoryDocsPayload>();
    const provider = vi.fn<StoryDocsProvider['extract']>(() => extraction.promise);
    const service = registerStoryDocsService({
      getIndex: () => getIndex(),
      storyDocsProvider: provider,
    });

    const extracting = service.commands.extractStoryDocs({ id: 'button' });
    await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
    getIndex = makeGetIndex(nextEntries);
    extraction.resolve(makeStoryDocsPayload());

    await expect(extracting).rejects.toThrow(OpenServiceDocgenMissingComponentError);
    expect(service.queries.storyDocs.get({ id: 'button', scope: 'all' })).toBeUndefined();
  });

  it('gets no payload when every component is extracted', async () => {
    let getIndex = makeGetIndex([
      makeStoryEntry('button--primary', 'Button'),
      makeStoryEntry('card--primary', 'Card'),
    ]);
    const extraction = Promise.withResolvers<void>();
    const provider = vi.fn<StoryDocsProvider['extract']>(async ({ entry }) => {
      await extraction.promise;
      return makeStoryDocsPayload({ id: entry.title.toLowerCase() });
    });
    const service = registerStoryDocsService({
      getIndex: () => getIndex(),
      storyDocsProvider: provider,
    });

    const extracting = service.commands.extractAllStoryDocs(undefined);
    await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
    getIndex = makeGetIndex([makeStoryEntry('card--primary', 'Card')]);
    extraction.resolve();
    await extracting;

    expect(Object.keys(service.queries.storyDocsForAllComponents.get())).toEqual(['card']);
  });
});
