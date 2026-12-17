import React, { useState } from 'react';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import preview from '../../../../../.storybook/preview.tsx';
import {
  getPreviewFrame,
  getPreviewFrameByWindow,
  isRetiredPreviewFrameWindow,
} from '../../../channels/postmessage/frames.ts';
import { Story } from './Story.tsx';
import type { StoryInstanceState } from './storyInstance.ts';

const STORY_ID = 'button-component--base';

type HrefOptions = { queryParams?: { args?: string }; embed?: boolean; freeze?: boolean };

// Mirrors the preview href of manager-api/url.ts for a local story.
const getStoryHrefs = fn((id: string, { queryParams, embed, freeze }: HrefOptions = {}) => ({
  managerHref: '',
  previewHref: [
    `iframe.html?id=${id}&viewMode=story`,
    queryParams?.args ? `&args=${queryParams.args}` : '',
    embed ? '&embed=true' : '',
    freeze ? '&freeze=finished' : '',
  ].join(''),
})).mockName('api::getStoryHrefs');

const managerContext: any = { state: {}, api: { getStoryHrefs } };

const LiveStory = ({ name }: { name: string }) => {
  const [label, setLabel] = useState(`Instance ${name}`);
  const [state, setState] = useState<StoryInstanceState>();

  return (
    <section data-testid={`instance-${name}`}>
      <Story id={STORY_ID} args={{ children: label }} height={120} onStateChange={setState} />
      <button type="button" onClick={() => setLabel(`Changed ${name}`)}>
        Change {name}
      </button>
      <output>
        {state?.status} {JSON.stringify(state?.args?.children)}
      </output>
    </section>
  );
};

const OTHER_STORY_ID = 'button-component--variants';

const SwitchingStory = () => {
  const [id, setId] = useState(STORY_ID);
  const [label, setLabel] = useState('First');

  return (
    <>
      <section data-testid="instance-live">
        <Story id={id} height={120} />
      </section>
      <section data-testid="instance-static">
        <Story id={STORY_ID} mode="static" args={{ children: label }} height={120} />
      </section>
      <button type="button" onClick={() => setId(OTHER_STORY_ID)}>
        Switch story
      </button>
      <button type="button" onClick={() => setLabel('Second')}>
        Change static args
      </button>
    </>
  );
};

const selectStory = fn().mockName('api::selectStory');
const setQueryParams = fn().mockName('api::setQueryParams');

// A manager that shows a page: no canvas is mounted, and no preview answers.
const pageContext: any = {
  state: {},
  api: {
    getStoryHrefs,
    getData: (id: string) => ({ type: 'story', id, initialArgs: { children: 'Button' } }),
    getCurrentStoryData: () => undefined,
    getUrlState: () => ({ viewMode: 'settings' }),
    getUserGlobals: () => ({}),
    getChannel: () => undefined,
    setQueryParams,
    selectStory,
  },
};

const meta = preview.meta({
  component: Story,
  decorators: [
    (StoryFn) => (
      <ManagerContext.Provider value={managerContext}>
        <StoryFn />
      </ManagerContext.Provider>
    ),
  ],
  parameters: {
    chromatic: { disableSnapshot: true },
  },
});

const getFrame = (canvasElement: HTMLElement, testId: string) =>
  waitFor(() => {
    const frame = within(canvasElement).getByTestId(testId).querySelector('iframe');
    expect(frame).not.toBeNull();
    return frame as HTMLIFrameElement;
  });

/** Two live previews of one story, each with its own args, next to a static one. */
export const SameStoryTwice = meta.story({
  render: () => (
    <>
      <LiveStory name="A" />
      <LiveStory name="B" />
      <section data-testid="instance-static">
        <Story id={STORY_ID} mode="static" args={{ children: 'Static' }} height={120} />
      </section>
    </>
  ),
  play: async ({ canvasElement, step }) => {
    const a = await getFrame(canvasElement, 'instance-A');
    const b = await getFrame(canvasElement, 'instance-B');
    const frozen = await getFrame(canvasElement, 'instance-static');

    await step('each frame is registered under its own instance id', async () => {
      await expect(new Set([a.id, b.id, frozen.id]).size).toBe(3);
      await expect(getPreviewFrame(a.id)?.element).toBe(a);
      await expect(getPreviewFrame(b.id)?.element).toBe(b);
      await expect(getPreviewFrame(frozen.id)?.element).toBe(frozen);
      await expect(getPreviewFrame(a.id)?.mode).toBe('live');
      await expect(getPreviewFrame(b.id)?.mode).toBe('live');
      await expect(getPreviewFrame(frozen.id)?.mode).toBe('muted');
    });

    await step('each frame boots with its own args', async () => {
      await expect(a.getAttribute('src')).toBe(
        `iframe.html?id=${STORY_ID}&viewMode=story&args=children:Instance+A`
      );
      await expect(b.getAttribute('src')).toBe(
        `iframe.html?id=${STORY_ID}&viewMode=story&args=children:Instance+B`
      );
      await expect(frozen.getAttribute('src')).toBe(
        `iframe.html?id=${STORY_ID}&viewMode=story&args=children:Static&embed=true&freeze=finished`
      );
      await expect(a).not.toHaveAttribute('data-is-storybook');
    });

    await step('changing the args of a live frame does not reload it', async () => {
      const src = a.getAttribute('src');
      await userEvent.click(within(canvasElement).getByRole('button', { name: 'Change A' }));

      const after = await getFrame(canvasElement, 'instance-A');
      await expect(after).toBe(a);
      await expect(after.getAttribute('src')).toBe(src);
      await expect(getPreviewFrame(a.id)?.element).toBe(a);
    });
  },
});

/** A new story id, or new args of a static instance, loads in a new iframe. */
export const NewDocumentInNewFrame = meta.story({
  render: () => <SwitchingStory />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step('a new story id replaces the live iframe', async () => {
      const before = await getFrame(canvasElement, 'instance-live');
      const beforeWindow = before.contentWindow;
      await userEvent.click(canvas.getByRole('button', { name: 'Switch story' }));

      const after = await waitFor(async () => {
        const frame = await getFrame(canvasElement, 'instance-live');
        expect(frame.getAttribute('src')).toContain(`id=${OTHER_STORY_ID}`);
        return frame;
      });
      await expect(after).not.toBe(before);
      await expect(after.id).toBe(before.id);
      await expect(getPreviewFrame(after.id)?.element).toBe(after);
      await expect(getPreviewFrameByWindow(beforeWindow)).toBeUndefined();
      await expect(isRetiredPreviewFrameWindow(beforeWindow)).toBe(true);
    });

    await step('new args replace the static iframe', async () => {
      const before = await getFrame(canvasElement, 'instance-static');
      await userEvent.click(canvas.getByRole('button', { name: 'Change static args' }));

      const after = await waitFor(async () => {
        const frame = await getFrame(canvasElement, 'instance-static');
        expect(frame.getAttribute('src')).toContain('args=children:Second');
        return frame;
      });
      await expect(after).not.toBe(before);
      await expect(getPreviewFrame(after.id)?.element).toBe(after);
      await expect(getPreviewFrame(after.id)?.mode).toBe('muted');
    });
  },
});

/** The control of an instance navigates the manager to the story as the instance shows it. */
export const OpenInCanvas = meta.story({
  decorators: [
    (StoryFn) => (
      <ManagerContext.Provider value={pageContext}>
        <StoryFn />
      </ManagerContext.Provider>
    ),
  ],
  render: () => (
    <>
      <section data-testid="instance-all">
        <Story
          id={STORY_ID}
          mode="static"
          args={{ children: 'Opened' }}
          globals={{ theme: 'dark' }}
          height={120}
          experimental_openInCanvas
        />
      </section>
      <section data-testid="instance-args">
        <Story
          id={STORY_ID}
          mode="static"
          args={{ children: 'Button' }}
          globals={{ theme: 'dark' }}
          height={120}
          experimental_openInCanvas={{ globals: false }}
        />
      </section>
      <section data-testid="instance-plain">
        <Story id={STORY_ID} mode="static" height={120} />
      </section>
    </>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const open = (testId: string) =>
      within(canvas.getByTestId(testId)).getByRole('button', { name: 'Open in canvas' });

    await step('an instance has the control only when asked for', async () => {
      await expect(
        within(canvas.getByTestId('instance-plain')).queryByRole('button')
      ).not.toBeInTheDocument();
    });

    await step('the URL takes the args that differ, and the globals', async () => {
      await userEvent.click(open('instance-all'));

      await expect(setQueryParams).toHaveBeenLastCalledWith({
        args: 'children:Opened',
        globals: 'theme:dark',
      });
      await expect(selectStory).toHaveBeenLastCalledWith(STORY_ID, undefined, { ref: undefined });
    });

    await step('the globals stay behind when the control says so', async () => {
      await userEvent.click(open('instance-args'));

      await expect(setQueryParams).toHaveBeenLastCalledWith({ args: null });
      await expect(selectStory).toHaveBeenCalledTimes(2);
    });
  },
});
