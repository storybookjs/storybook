import React, { useState } from 'react';

import { SET_CURRENT_STORY } from 'storybook/internal/core-events';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, userEvent } from 'storybook/test';

import preview from '../../../../../.storybook/preview.tsx';
import { Preview } from './Preview.tsx';

const refId = 'other';
const refs = { [refId]: { id: refId, url: 'https://other.example', previewInitialized: true } };

interface Selection {
  storyId: string;
  refId?: string;
}

const selections: Record<string, Selection> = {
  'host a': { storyId: 'button--a' },
  'ref a': { storyId: 'button--a', refId },
  'host b': { storyId: 'button--b' },
  'ref b': { storyId: 'button--b', refId },
};

const emit = fn().mockName('api::emit');

const api: any = {
  emit,
  getShowToolbarWithCustomisations: (shown: boolean) => shown,
  getElements: () => ({}),
  getData: (storyId: string, ref?: string) => ({
    type: 'story',
    id: storyId,
    ...(ref && { refId: ref }),
  }),
  renderPreview: (storyId: string) => <output>{storyId}</output>,
};

const meta = preview.meta({
  component: Preview,
  parameters: { layout: 'fullscreen' },
  beforeEach: () => {
    emit.mockClear();
  },
});

/** Switching between a composed Storybook and the host selects the story in the frame shown. */
export const SelectsTheStoryInTheShownFrame = meta.story({
  render: () => {
    const [selection, setSelection] = useState(selections['host a']);
    const state: any = {
      ...selection,
      viewMode: 'story',
      refs,
      customQueryParams: {},
      previewInitialized: true,
    };
    return (
      <ManagerContext.Provider value={{ state, api }}>
        {Object.entries(selections).map(([name, value]) => (
          <button key={name} type="button" onClick={() => setSelection(value)}>
            {name}
          </button>
        ))}
        <Preview
          api={api}
          storyId={selection.storyId}
          refId={selection.refId}
          entry={api.getData(selection.storyId, selection.refId)}
          viewMode="story"
          refs={refs as any}
          options={{ showToolbar: false }}
          path={`/story/${selection.storyId}`}
          queryParams={{}}
          description=""
          baseUrl="iframe.html"
          withLoader={false}
          tools={[]}
          toolsExtra={[]}
          wrappers={[]}
        />
      </ManagerContext.Provider>
    );
  },
  play: async ({ canvas, step }) => {
    const select = (name: string) => userEvent.click(canvas.getByRole('button', { name }));
    const selected = (storyId: string, target?: string) => [
      SET_CURRENT_STORY,
      { storyId, viewMode: 'story', options: { target } },
    ];

    await step('the first selection is not announced', async () => {
      await expect(emit).not.toHaveBeenCalled();
    });

    await step('host to a composed Storybook, same story id', async () => {
      await select('ref a');
      await expect(emit.mock.calls).toEqual([selected('button--a', refId)]);
    });

    await step('and back to the host', async () => {
      await select('host a');
      await expect(emit.mock.calls).toEqual([
        selected('button--a', refId),
        selected('button--a', undefined),
      ]);
    });

    await step('another story id is announced once, as before', async () => {
      await select('host b');
      await select('ref b');
      await select('ref a');
      await expect(emit.mock.calls.slice(2)).toEqual([
        selected('button--b', undefined),
        selected('button--b', refId),
        selected('button--a', refId),
      ]);
    });

    await step('the same selection again is not announced', async () => {
      await select('ref a');
      await expect(emit).toHaveBeenCalledTimes(5);
    });
  },
});
