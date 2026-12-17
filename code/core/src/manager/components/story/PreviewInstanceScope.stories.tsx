import React, { type FC, useState } from 'react';

import { getChannel } from 'storybook/internal/channels';
import {
  FORCE_REMOUNT,
  GLOBALS_UPDATED,
  RESET_STORY_ARGS,
  STORY_ARGS_UPDATED,
  STORY_RENDERED,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import type { StepFunction } from 'storybook/internal/csf';

import {
  type Combo,
  ManagerContext,
  useArgTypes,
  useArgs,
  useChannel,
  useGlobalTypes,
  useGlobals,
  useParameter,
  useStorybookApi,
  useStorybookState,
} from 'storybook/manager-api';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import preview from '../../../../../.storybook/preview.tsx';
import { hasPreviewFrameSender } from '../../../channels/postmessage/frames.ts';
import { PostMessageTransport } from '../../../channels/postmessage/index.ts';
import { PreviewInstanceScope } from './PreviewInstanceScope.tsx';
import { Story } from './Story.tsx';
import { getMockPreviewUrl } from './mockPreview.ts';

const STORY_ID = 'button-component--base';
const WATCHED_EVENTS = [
  UPDATE_STORY_ARGS,
  RESET_STORY_ARGS,
  STORY_ARGS_UPDATED,
  UPDATE_GLOBALS,
  GLOBALS_UPDATED,
  FORCE_REMOUNT,
];

type HrefOptions = { queryParams?: { args?: string } };

// The story as the canvas of the page has it: no instance may change it.
const CANVAS_ENTRY = {
  type: 'story',
  id: STORY_ID,
  prepared: true,
  args: { children: 'Canvas' },
  initialArgs: { children: 'Button' },
  argTypes: {},
  parameters: {},
};

const PAGE_GLOBALS = { theme: 'page', sb_theme: 'page' };

const hostApi = {
  getStoryHrefs: fn().mockName('api::getStoryHrefs'),
  getData: fn(() => CANVAS_ENTRY).mockName('api::getData'),
  getCurrentStoryData: fn(() => CANVAS_ENTRY).mockName('api::getCurrentStoryData'),
  getCurrentParameter: fn().mockName('api::getCurrentParameter'),
  getGlobals: () => PAGE_GLOBALS,
  getUserGlobals: () => PAGE_GLOBALS,
  getStoryGlobals: () => ({}),
  getGlobalTypes: () => ({}),
  getUrlState: () => ({ viewMode: 'settings' }),
  getRefs: () => ({}),
  on: fn().mockName('api::on'),
  off: fn().mockName('api::off'),
  emit: fn().mockName('api::emit'),
  updateStoryArgs: fn().mockName('api::updateStoryArgs'),
  resetStoryArgs: fn().mockName('api::resetStoryArgs'),
  updateGlobals: fn().mockName('api::updateGlobals'),
};

const managerContext = {
  state: { storyId: STORY_ID, path: '/settings/about' },
  api: hostApi,
} as unknown as Combo;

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

interface ProbeProps {
  name: string;
  globalKey: string;
  parameterKey: string;
}

// Panel code as an addon writes it: the stock hooks only, and no word about a frame.
const Probe: FC<ProbeProps> = ({ name, globalKey, parameterKey }) => {
  const [args, updateArgs, resetArgs, initialArgs] = useArgs();
  const [globals, updateGlobals, , userGlobals] = useGlobals();
  const argTypes = useArgTypes();
  const globalTypes = useGlobalTypes();
  const parameter = useParameter<unknown>(parameterKey);
  const api = useStorybookApi();
  const { storyId, path } = useStorybookState();
  const [rendered, setRendered] = useState(0);
  const emit = useChannel({ [STORY_RENDERED]: () => setRendered((count) => count + 1) });
  const read = {
    storyId,
    path,
    current: api.getCurrentStoryData()?.id,
    children: args?.children,
    initial: initialArgs?.children,
    argTypes: Object.keys(argTypes).sort(),
    parameter,
    global: globals[globalKey],
    userGlobal: userGlobals[globalKey],
    hasGlobalType: globalKey in globalTypes,
    rendered,
  };

  return (
    <div data-testid={`probe-${name}`}>
      <output>{JSON.stringify(read)}</output>
      <button type="button" onClick={() => updateArgs({ children: `Probe ${name}` })}>
        Update {name}
      </button>
      <button type="button" onClick={() => resetArgs(['children'])}>
        Reset {name}
      </button>
      <button type="button" onClick={() => emit(FORCE_REMOUNT, { storyId })}>
        Remount {name}
      </button>
      <button type="button" onClick={() => updateGlobals({ [globalKey]: 'dark' })}>
        Darken {name}
      </button>
    </div>
  );
};

// Renders again on every report of its instance, with a new args object each time.
const Scoped: FC<ProbeProps> = (props) => {
  const { name } = props;
  const [, setReports] = useState(0);

  return (
    <section data-testid={`instance-${name}`}>
      <PreviewInstanceScope>
        <Story
          id={STORY_ID}
          args={{ children: `Instance ${name}` }}
          height={80}
          onStateChange={() => setReports((count) => count + 1)}
        />
        <Probe {...props} />
      </PreviewInstanceScope>
    </section>
  );
};

const Bench: FC<Omit<ProbeProps, 'name'>> = (props) => (
  <>
    <Scoped name="A" {...props} />
    <Scoped name="B" {...props} />
    <Probe name="page" {...props} />
  </>
);

const meta = preview.meta({
  component: PreviewInstanceScope,
  decorators: [
    (StoryFn) => (
      <ManagerContext.Provider value={managerContext}>
        <StoryFn />
      </ManagerContext.Provider>
    ),
  ],
  beforeEach: () => {
    onGlobalChannel.mockClear();
    Object.values(hostApi).forEach((member) => 'mockClear' in member && member.mockClear());
    return watchGlobalChannel();
  },
  parameters: {
    chromatic: { disableSnapshot: true },
  },
});

const readProbe = (canvasElement: HTMLElement, name: string) =>
  JSON.parse(
    within(within(canvasElement).getByTestId(`probe-${name}`)).getByRole('status').textContent ?? ''
  );

const getFrame = (canvasElement: HTMLElement, name: string) =>
  within(canvasElement)
    .getByTestId(`instance-${name}`)
    .querySelector('iframe') as HTMLIFrameElement;

const getRoot = (frame: HTMLIFrameElement) =>
  frame.contentDocument?.getElementById('storybook-root') as HTMLElement;

const playProbes =
  ({ argTypes, parameter }: { argTypes: string[]; parameter: unknown }) =>
  async ({ canvasElement, step }: { canvasElement: HTMLElement; step: StepFunction }) => {
    const canvas = within(canvasElement);
    const click = (name: string) => userEvent.click(canvas.getByRole('button', { name }));
    const read = (name: string) => readProbe(canvasElement, name);

    await step('a probe in a scope reads the story of its own frame', async () => {
      await waitFor(
        () => {
          expect(read('A')).toMatchObject({ children: 'Instance A', rendered: 1 });
          expect(read('B')).toMatchObject({ children: 'Instance B', rendered: 1 });
        },
        { timeout: 20_000 }
      );
      const own = {
        storyId: STORY_ID,
        path: `/story/${STORY_ID}`,
        current: STORY_ID,
        initial: 'Button',
        argTypes,
        parameter,
        hasGlobalType: true,
      };
      await expect(read('A')).toMatchObject(own);
      await expect(read('B')).toMatchObject(own);
      await expect(getRoot(getFrame(canvasElement, 'A'))).toHaveTextContent('Instance A');
      await expect(getRoot(getFrame(canvasElement, 'B'))).toHaveTextContent('Instance B');
    });

    const a = getFrame(canvasElement, 'A');
    const b = getFrame(canvasElement, 'B');
    const aWindow = a.contentWindow;
    const beforeB = read('B');

    await step('its args go to its own frame, which keeps its document', async () => {
      await click('Update A');

      await waitFor(() => expect(read('A').children).toBe('Probe A'));
      await waitFor(() => expect(getRoot(a)).toHaveTextContent('Probe A'));
      await expect(a.contentWindow).toBe(aWindow);
      await expect(getRoot(b)).toHaveTextContent('Instance B');
    });

    await step('its reset takes its own frame back to the initial args', async () => {
      await click('Reset A');

      await waitFor(() => expect(read('A').children).toBe('Button'));
      await waitFor(() => expect(getRoot(a)).toHaveTextContent('Button'));
      await expect(getRoot(a)).not.toHaveTextContent('Probe A');
    });

    await step('what it emits reaches its own frame, and it hears the answer', async () => {
      const { rendered } = read('A');
      await click('Remount A');

      await waitFor(() => expect(read('A').rendered).toBeGreaterThan(rendered));
    });

    await step('its globals are those of its own frame', async () => {
      await click('Darken A');

      await waitFor(() => expect(read('A')).toMatchObject({ global: 'dark', userGlobal: 'dark' }));
      await expect(a.contentWindow).toBe(aWindow);
    });

    await step(
      'the other frame, the page and the channel of the page noticed nothing',
      async () => {
        await expect(read('B')).toEqual(beforeB);
        await expect(getRoot(b)).toHaveTextContent('Instance B');
        await expect(read('page')).toMatchObject({
          children: 'Canvas',
          global: 'page',
          rendered: 0,
        });
        await expect(CANVAS_ENTRY.args).toEqual({ children: 'Canvas' });
        await expect(hostApi.updateStoryArgs).not.toHaveBeenCalled();
        await expect(hostApi.resetStoryArgs).not.toHaveBeenCalled();
        await expect(hostApi.updateGlobals).not.toHaveBeenCalled();
        await expect(hostApi.emit).not.toHaveBeenCalled();
        await expect(onGlobalChannel).not.toHaveBeenCalled();
      }
    );

    await step('a probe outside a scope talks to the page', async () => {
      await click('Update page');
      await click('Remount page');

      await expect(hostApi.updateStoryArgs).toHaveBeenCalledWith(CANVAS_ENTRY, {
        children: 'Probe page',
      });
      await expect(hostApi.emit).toHaveBeenCalledWith(FORCE_REMOUNT, { storyId: STORY_ID });
      await expect(read('A').children).toBe('Button');
      await expect(read('B')).toEqual(beforeB);
    });
  };

/** Two scopes over two live instances of one story: hook-based panel code talks to its own frame. */
export const TwoScopesOverOneStory = meta.story({
  render: () => <Bench globalKey="theme" parameterKey="layout" />,
  beforeEach: () => {
    hostApi.getStoryHrefs.mockImplementation((id: string, { queryParams }: HrefOptions = {}) => ({
      managerHref: '',
      previewHref: `${getMockPreviewUrl()}#id=${id}${queryParams?.args ? `&args=${queryParams.args}` : ''}`,
    }));
  },
  play: playProbes({ argTypes: ['children', 'size'], parameter: 'centered' }),
});

/** The same, over the previews of the Storybook this story is shown in: there is none in Vitest. */
export const TwoScopesOverRealPreviews = meta.story({
  tags: ['!vitest'],
  render: () => <Bench globalKey="sb_theme" parameterKey="__isArgsStory" />,
  beforeEach: () => {
    hostApi.getStoryHrefs.mockImplementation((id: string, { queryParams }: HrefOptions = {}) => ({
      managerHref: '',
      previewHref: `iframe.html?id=${id}&viewMode=story${queryParams?.args ? `&args=${queryParams.args}` : ''}`,
    }));
  },
  // The arg types of this Storybook come from its docgen service, not from the preview.
  play: playProbes({ argTypes: [], parameter: true }),
});
