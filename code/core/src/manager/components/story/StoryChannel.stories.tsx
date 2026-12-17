import React, { type FC, useState } from 'react';

import { getChannel } from 'storybook/internal/channels';
import {
  GLOBALS_UPDATED,
  MANAGER_INERT_ATTRIBUTE_CHANGED,
  PREVIEW_KEYDOWN,
  UPDATE_GLOBALS,
} from 'storybook/internal/core-events';
import type { Globals } from 'storybook/internal/types';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import preview from '../../../../../.storybook/preview.tsx';
import {
  broadcastToPreviewFrames,
  getPreviewFrame,
  hasPreviewFrameSender,
} from '../../../channels/postmessage/frames.ts';
import { PostMessageTransport } from '../../../channels/postmessage/index.ts';
import { Story } from './Story.tsx';
import { getMockPreviewUrl, readMockPreview } from './mockPreview.ts';
import type { StoryInstanceState } from './storyInstance.ts';

const STORY_ID = 'button-component--base';
const WATCHED_EVENTS = [UPDATE_GLOBALS, GLOBALS_UPDATED, PREVIEW_KEYDOWN];

type HrefOptions = {
  queryParams?: { args?: string; globals?: string };
  embed?: boolean;
  refId?: string;
};

const OLD_REF_ID = 'old';

// Like manager-api/url.ts, the href of a composed Storybook carries no globals.
const getStoryHrefs = fn((id: string, { queryParams, embed, refId }: HrefOptions = {}) => ({
  managerHref: '',
  previewHref: [
    `${getMockPreviewUrl()}#id=${id}`,
    queryParams?.args ? `&args=${queryParams.args}` : '',
    !refId && queryParams?.globals ? `&globals=${queryParams.globals}` : '',
    embed ? '&embed=true' : '',
    refId ? `&refId=${refId}` : '',
    refId === OLD_REF_ID ? '&legacy=1' : '',
  ].join(''),
})).mockName('api::getStoryHrefs');

const handleKeydownEvent = fn().mockName('api::handleKeydownEvent');
const emit = fn().mockName('api::emit');

const managerContext: any = {
  state: {},
  api: {
    getStoryHrefs,
    handleKeydownEvent,
    emit,
    getUserGlobals: () => ({}),
    getRefs: () => ({ docs: { id: 'docs' }, [OLD_REF_ID]: { id: OLD_REF_ID } }),
  },
};

// What reached the channel every addon listens to, instead of the channel of one instance.
const onGlobalChannel = fn().mockName('global channel');

// Story tests have no channel transport of their own; a running Storybook has the preview's.
const watchGlobalChannel = () => {
  if (!hasPreviewFrameSender()) {
    new PostMessageTransport({ page: 'manager' }).setHandler((event) =>
      onGlobalChannel(event.type)
    );
  }
  const channel = getChannel();
  const listeners = WATCHED_EVENTS.map((type) => [type, () => onGlobalChannel(type)] as const);
  listeners.forEach(([type, listener]) => channel?.on(type, listener));
  return () => listeners.forEach(([type, listener]) => channel?.off(type, listener));
};

const GlobalsBench: FC = () => {
  const [globals, setGlobals] = useState<Globals>({ theme: 'dark' });

  return (
    <>
      <button type="button" onClick={() => setGlobals({ theme: 'dark', locale: 'fr' })}>
        Add locale
      </button>
      <button type="button" onClick={() => setGlobals({ locale: 'fr' })}>
        Drop theme
      </button>
      <section data-testid="instance-own">
        <Story id={STORY_ID} globals={globals} height={80} />
      </section>
      <section data-testid="instance-other">
        <Story id={STORY_ID} height={80} />
      </section>
      <section data-testid="instance-static">
        <Story id={STORY_ID} mode="static" globals={globals} height={80} />
      </section>
    </>
  );
};

// Renders again on every report of its instance, with a new globals object each time.
const ReportingHolder: FC<{ refId?: string; globals: Globals; name: string }> = ({
  refId,
  globals,
  name,
}) => {
  const [state, setState] = useState<StoryInstanceState>();

  return (
    <section data-testid={`instance-${name}`}>
      <Story
        id={STORY_ID}
        refId={refId}
        globals={{ ...globals }}
        height={80}
        onStateChange={setState}
      />
      <output>
        {state?.status} {state?.error}
      </output>
    </section>
  );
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
  beforeEach: () => {
    onGlobalChannel.mockClear();
    return watchGlobalChannel();
  },
  parameters: {
    chromatic: { disableSnapshot: true },
  },
});

const getFrame = (canvasElement: HTMLElement, testId: string) =>
  within(canvasElement).getByTestId(testId).querySelector('iframe') as HTMLIFrameElement;

/** The frame of a holder, once its stand-in preview rendered the story. */
const getRenderedFrame = (canvasElement: HTMLElement, testId: string) =>
  waitFor(() => {
    const frame = getFrame(canvasElement, testId);
    expect(readMockPreview(frame).story).toBe(STORY_ID);
    return frame;
  });

const pressInside = (frame: HTMLIFrameElement, init: KeyboardEventInit) =>
  frame.contentDocument?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));

/** New globals reach the one live instance they belong to, in the document it already has. */
export const GlobalsOfOneInstance = meta.story({
  render: () => <GlobalsBench />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const own = await getRenderedFrame(canvasElement, 'instance-own');
    const other = await getRenderedFrame(canvasElement, 'instance-other');
    const frozen = await getRenderedFrame(canvasElement, 'instance-static');
    const ownWindow = own.contentWindow;
    const ownSrc = own.getAttribute('src');
    const managerUrl = window.location.href;

    await step('each instance boots with its own globals', async () => {
      await expect(ownSrc).toBe(`${getMockPreviewUrl()}#id=${STORY_ID}&globals=theme:dark`);
      await expect(other.getAttribute('src')).toBe(`${getMockPreviewUrl()}#id=${STORY_ID}`);
      await expect(frozen.getAttribute('src')).toBe(
        `${getMockPreviewUrl()}#id=${STORY_ID}&globals=theme:dark&embed=true`
      );
      await expect(readMockPreview(own).globals).toEqual({ theme: 'dark', locale: 'en' });
      await expect(readMockPreview(other).globals).toEqual({ theme: 'light', locale: 'en' });
    });

    const otherRenders = readMockPreview(other).renders;

    await step('a live instance takes new globals without a new document', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Add locale' }));

      await waitFor(() =>
        expect(readMockPreview(own).globals).toEqual({ theme: 'dark', locale: 'fr' })
      );
      await expect(getFrame(canvasElement, 'instance-own')).toBe(own);
      await expect(own.contentWindow).toBe(ownWindow);
      await expect(own.getAttribute('src')).toBe(ownSrc);
      await expect(readMockPreview(own).mounts).toBe(1);
    });

    await step('a global that is dropped goes back to its initial value', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Drop theme' }));

      await waitFor(() =>
        expect(readMockPreview(own).globals).toEqual({ theme: 'light', locale: 'fr' })
      );
      await expect(own.contentWindow).toBe(ownWindow);
      await expect(readMockPreview(own).mounts).toBe(1);
    });

    await step('a static instance loads its new globals in a new frame', async () => {
      const after = await waitFor(() => {
        const frame = getFrame(canvasElement, 'instance-static');
        expect(frame.getAttribute('src')).toContain('&globals=locale:fr&embed=true');
        return frame;
      });
      await expect(after).not.toBe(frozen);
      await expect(getPreviewFrame(after.id)?.mode).toBe('muted');
    });

    await step('nothing else noticed: the other instance, the channel, the address', async () => {
      await expect(readMockPreview(other)).toMatchObject({
        globals: { theme: 'light', locale: 'en' },
        renders: otherRenders,
      });
      await expect(onGlobalChannel).not.toHaveBeenCalled();
      await expect(emit).not.toHaveBeenCalled();
      await expect(window.location.href).toBe(managerUrl);
    });
  },
});

/** A key pressed inside a focused live instance runs the manager's shortcut for it. */
export const ShortcutFromInsideAFrame = meta.story({
  render: () => (
    <>
      <button type="button">Outside</button>
      <section data-testid="instance-live">
        <Story id={STORY_ID} height={80} />
      </section>
      <section data-testid="instance-ref">
        <Story id={STORY_ID} refId="docs" height={80} />
      </section>
      <section data-testid="instance-static">
        <Story id={STORY_ID} mode="static" height={80} />
      </section>
    </>
  ),
  play: async ({ canvasElement, step }) => {
    const live = await getRenderedFrame(canvasElement, 'instance-live');
    const ref = await getRenderedFrame(canvasElement, 'instance-ref');
    const frozen = await getRenderedFrame(canvasElement, 'instance-static');
    const key = { key: 'f', code: 'KeyF', keyCode: 70, shiftKey: true };
    handleKeydownEvent.mockClear();

    await step('a key in the focused frame reaches the shortcut handler', async () => {
      live.focus();
      await expect(document.activeElement).toBe(live);
      pressInside(live, key);

      await waitFor(() => expect(handleKeydownEvent).toHaveBeenCalledTimes(1));
      await expect(handleKeydownEvent).toHaveBeenCalledWith({
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: true,
        key: 'f',
        code: 'KeyF',
        keyCode: 70,
      });
    });

    await step('a key in a frame without the focus is ignored', async () => {
      within(canvasElement).getByRole('button', { name: 'Outside' }).focus();
      pressInside(live, key);
      await new Promise((resolve) => setTimeout(resolve, 100));

      await expect(handleKeydownEvent).toHaveBeenCalledTimes(1);
    });

    await step('a composed Storybook and a static instance forward nothing', async () => {
      ref.focus();
      pressInside(ref, key);
      frozen.focus();
      pressInside(frozen, key);
      await new Promise((resolve) => setTimeout(resolve, 100));

      await expect(handleKeydownEvent).toHaveBeenCalledTimes(1);
    });

    await step('the key never reached the channel of the manager', async () => {
      await expect(onGlobalChannel).not.toHaveBeenCalled();
      await expect(emit).not.toHaveBeenCalled();
    });
  },
});

/** A live instance follows the manager into and out of a focus trap. */
export const InertManager = meta.story({
  render: () => (
    <>
      <div id="root" data-testid="manager-root" {...{ inert: '' }} />
      <section data-testid="instance-live">
        <Story id={STORY_ID} height={80} />
      </section>
      <section data-testid="instance-static">
        <Story id={STORY_ID} mode="static" height={80} />
      </section>
    </>
  ),
  play: async ({ canvasElement, step }) => {
    const live = await getRenderedFrame(canvasElement, 'instance-live');
    const frozen = await getRenderedFrame(canvasElement, 'instance-static');

    await step('a frame that boots while the manager is inert is told so', async () => {
      await waitFor(() => expect(readMockPreview(live).inert).toBe(true));
    });

    await step('a change is broadcast to live instances only', async () => {
      within(canvasElement).getByTestId('manager-root').removeAttribute('inert');
      broadcastToPreviewFrames(MANAGER_INERT_ATTRIBUTE_CHANGED, false);

      await waitFor(() => expect(readMockPreview(live).inert).toBe(false));
      await expect(readMockPreview(frozen).inert).toBeUndefined();
      await expect(onGlobalChannel).not.toHaveBeenCalled();
    });
  },
});

/** Globals a preview does not report back, or reports the old way, are sent once and not again. */
export const GlobalsThePreviewDoesNotConfirm = meta.story({
  render: () => (
    <>
      <ReportingHolder name="old" refId={OLD_REF_ID} globals={{ theme: 'dark', outline: true }} />
      <ReportingHolder name="static-ref" refId="docs" globals={{ theme: 'dark' }} />
    </>
  ),
  play: async ({ canvasElement, step }) => {
    const old = await getRenderedFrame(canvasElement, 'instance-old');

    await step('a composed Storybook boots with the globals of its instance', async () => {
      await expect(old.getAttribute('src')).toBe(
        `${getMockPreviewUrl()}#id=${STORY_ID}&refId=${OLD_REF_ID}&legacy=1&globals=theme:dark;outline:!true`
      );
      await expect(readMockPreview(old).globals).toEqual({ theme: 'dark', locale: 'en' });
    });

    await step(
      'the instance does not keep sending them, and the story is not rendered again',
      async () => {
        await waitFor(() =>
          expect(within(canvasElement).getByTestId('instance-old')).toHaveTextContent('rendered')
        );
        await new Promise((resolve) => setTimeout(resolve, 300));
        const { renders } = readMockPreview(old);
        await new Promise((resolve) => setTimeout(resolve, 500));

        await expect(readMockPreview(old).renders).toBe(renders);
        await expect(renders).toBeLessThan(4);
        await expect(readMockPreview(old).mounts).toBe(1);
      }
    );

    await step('nothing of it reached the channel of the manager', async () => {
      await expect(onGlobalChannel).not.toHaveBeenCalled();
      await expect(emit).not.toHaveBeenCalled();
    });
  },
});

/** A story of a composed Storybook this manager does not have reports an error and breaks nothing. */
export const UnknownComposedStorybook = meta.story({
  render: () => (
    <>
      <ReportingHolder name="gone" refId="gone" globals={{}} />
      <section data-testid="instance-live">
        <Story id={STORY_ID} height={80} />
      </section>
    </>
  ),
  play: async ({ canvasElement }) => {
    const gone = within(canvasElement).getByTestId('instance-gone');

    await waitFor(() =>
      expect(gone).toHaveTextContent('error There is no composed Storybook with the id "gone"')
    );
    await expect(gone.querySelector('iframe')).toBeNull();
    await getRenderedFrame(canvasElement, 'instance-live');
    await expect(getStoryHrefs).not.toHaveBeenCalledWith(
      STORY_ID,
      expect.objectContaining({ refId: 'gone' })
    );
  },
});
