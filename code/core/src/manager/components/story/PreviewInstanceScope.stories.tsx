import React, { type FC, useCallback, useState, useSyncExternalStore } from 'react';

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
  addons,
  internal_fullStatusStore,
  useArgTypes,
  useArgs,
  useChannel,
  useGlobalTypes,
  useGlobals,
  useParameter,
  useStorybookApi,
  useStorybookState,
} from 'storybook/manager-api';
import type { DocgenService } from 'storybook/open-service';
import { getService } from 'storybook/preview-api';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';

import preview from '../../../../../.storybook/preview.tsx';
import {
  STATUS_TYPE_ID_COMPONENT_TEST,
  STORYBOOK_ADDON_TEST_CHANNEL,
} from '../../../../../addons/vitest/src/constants.ts';
import { Title as ActionsTitle } from '../../../actions/components/Title.tsx';
import ActionLogger from '../../../actions/containers/ActionLogger/index.tsx';
import { hasPreviewFrameSender } from '../../../channels/postmessage/frames.ts';
import { PostMessageTransport } from '../../../channels/postmessage/index.ts';
import { Panel as InteractionsPanel } from '../../../component-testing/components/Panel.tsx';
import { PanelTitle as InteractionsTitle } from '../../../component-testing/components/PanelTitle.tsx';
import { ControlsPanel } from '../../../controls/components/ControlsPanel.tsx';
import { EVENTS as INSTRUMENTER_EVENTS } from '../../../instrumenter/EVENTS.ts';
import { UNSELECT_STORY } from '../../../shared/constants/preview-instance.ts';
import { buildQueryState } from '../../../shared/open-service/query-state.ts';
import { FrameToolbar } from './FrameToolbar.tsx';
import { PreviewFrameSurface, useFrameSurface } from './PreviewFrameSurface.tsx';
import { PreviewInstanceScope } from './PreviewInstanceScope.tsx';
import { Story } from './Story.tsx';
import { getMockPreviewUrl, readMockPreview } from './mockPreview.ts';

const STORY_ID = 'button-component--base';
const PLAY_STORY_ID = 'core-component-test-basics--type-and-clear';
const PLAY_STEPS = 3;
const WATCHED_EVENTS = [
  INSTRUMENTER_EVENTS.START,
  INSTRUMENTER_EVENTS.BACK,
  INSTRUMENTER_EVENTS.GOTO,
  INSTRUMENTER_EVENTS.NEXT,
  INSTRUMENTER_EVENTS.END,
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
  getSelectedPanel: () => 'storybook/interactions/panel',
  getDocsUrl: () => '',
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
    [saveStory, createStory].forEach((mock) => mock.mockClear());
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

const DOCGEN = {
  id: 'button-component',
  name: 'Button',
  path: './Button.stories.tsx',
  jsDocTags: {},
  stories: [],
  argTypes: {
    children: { name: 'children', type: { name: 'string' } },
    size: { name: 'size', type: { name: 'string' } },
  },
};

const queryDocgen = fn(() => DOCGEN).mockName('docgenService::docgen');

// Answers at once, as the service does for a component it has extracted before.
const mockDocgenService = {
  queries: {
    docgen: Object.assign(queryDocgen, {
      get: () => undefined,
      subscribe: (_input: unknown, callback: (state: unknown) => void) => {
        callback(
          buildQueryState(queryDocgen(), {
            status: 'success',
            error: undefined,
            loadStatus: 'idle',
          })
        );
        return () => {};
      },
      loaded: async () => DOCGEN,
    }),
  },
} as unknown as DocgenService;

const saveStory = fn(async () => {}).mockName('saveStory');
const createStory = fn(async () => {}).mockName('createStory');

interface ControlledProps {
  name: string;
  docgenService: () => DocgenService;
  // The panel is opened by hand, as a tab that was not the active one.
  late?: boolean;
}

// The Controls panel as the manager registers it, next to the frame it should edit.
const Controlled: FC<ControlledProps> = ({ name, docgenService, late = false }) => {
  const [isOpen, setOpen] = useState(!late);

  return (
    <section data-testid={`instance-${name}`}>
      <PreviewInstanceScope>
        <Story id={STORY_ID} args={{ children: `Instance ${name}` }} height={80} />
        {isOpen ? (
          <div data-testid={`controls-${name}`}>
            <ControlsPanel
              saveStory={saveStory}
              createStory={createStory}
              docgenService={docgenService()}
            />
          </div>
        ) : (
          <button type="button" onClick={() => setOpen(true)}>
            Open controls {name}
          </button>
        )}
        <Probe name={name} globalKey="theme" parameterKey="controls" />
      </PreviewInstanceScope>
    </section>
  );
};

const ControlsBench: FC<Pick<ControlledProps, 'docgenService'>> = ({ docgenService }) => (
  <>
    <Controlled name="A" docgenService={docgenService} />
    <Controlled name="B" docgenService={docgenService} late />
    <Probe name="page" globalKey="theme" parameterKey="controls" />
  </>
);

const playControls = async ({
  canvasElement,
  step,
}: {
  canvasElement: HTMLElement;
  step: StepFunction;
}) => {
  const canvas = within(canvasElement);
  const read = (name: string) => readProbe(canvasElement, name);
  const getControl = (name: string) =>
    canvas
      .getByTestId(`controls-${name}`)
      .querySelector('textarea[name="children"]') as HTMLTextAreaElement;
  const a = getFrame(canvasElement, 'A');
  const b = getFrame(canvasElement, 'B');

  await step('the panel of a frame shows the args of that frame', async () => {
    await waitFor(() => expect(getControl('A')).toHaveValue('Instance A'), { timeout: 10_000 });
    await waitFor(() => expect(read('B')).toMatchObject({ children: 'Instance B', rendered: 1 }), {
      timeout: 20_000,
    });
    await expect(getRoot(a)).toHaveTextContent('Instance A');
    await expect(getRoot(b)).toHaveTextContent('Instance B');
  });

  await step('a panel that opens after its frame rendered shows them as well', async () => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open controls B' }));

    await waitFor(() => expect(getControl('B')).toHaveValue('Instance B'));
  });

  const aWindow = a.contentWindow;
  const beforeB = read('B');

  await step('editing a control changes that frame, which keeps its document', async () => {
    await userEvent.clear(getControl('A'));
    await userEvent.type(getControl('A'), 'Edited in A');

    await waitFor(() => expect(read('A').children).toBe('Edited in A'));
    await waitFor(() => expect(getRoot(a)).toHaveTextContent('Edited in A'));
    await expect(a.contentWindow).toBe(aWindow);
  });

  await step('the changed args cannot be saved from the panel of a frame', async () => {
    await expect(canvas.queryByText('Update story')).toBeNull();
    await expect(canvas.queryByRole('button', { name: /Create new story/ })).toBeNull();
    await expect(read('A').parameter).toMatchObject({ disableSaveFromUI: true });
  });

  await step('the other frame, its panel and the page stay as they were', async () => {
    await expect(getRoot(b)).toHaveTextContent('Instance B');
    await expect(getControl('B')).toHaveValue('Instance B');
    await expect(read('B')).toEqual(beforeB);
    await expect(read('page')).toMatchObject({ children: 'Canvas', rendered: 0 });
    await expect(CANVAS_ENTRY.args).toEqual({ children: 'Canvas' });
  });

  await step('resetting the controls takes that frame back to its initial args', async () => {
    await userEvent.click(
      within(canvas.getByTestId('controls-A')).getByRole('button', { name: 'Reset controls' })
    );

    await waitFor(() => expect(read('A').children).toBe('Button'));
    await waitFor(() => expect(getRoot(a)).toHaveTextContent('Button'));
    await expect(getRoot(a)).not.toHaveTextContent('Edited in A');
    await waitFor(() => expect(getControl('A')).toHaveValue('Button'));
    await expect(a.contentWindow).toBe(aWindow);
  });

  await step('nothing went through the page', async () => {
    await expect(getRoot(b)).toHaveTextContent('Instance B');
    await expect(getControl('B')).toHaveValue('Instance B');
    await expect(hostApi.updateStoryArgs).not.toHaveBeenCalled();
    await expect(hostApi.resetStoryArgs).not.toHaveBeenCalled();
    await expect(hostApi.emit).not.toHaveBeenCalled();
    await expect(onGlobalChannel).not.toHaveBeenCalled();
    await expect(saveStory).not.toHaveBeenCalled();
    await expect(createStory).not.toHaveBeenCalled();
  });
};

// The canvas of the page shows the same story as the frames, and has not played it.
const playPageContext = {
  state: { storyId: PLAY_STORY_ID, path: `/story/${PLAY_STORY_ID}` },
  api: {
    ...hostApi,
    getUrlState: () => ({ storyId: PLAY_STORY_ID, path: `/story/${PLAY_STORY_ID}` }),
  },
} as unknown as Combo;

// The Interactions panel and its tab title as the manager registers them.
const StockInteractions: FC<{ name: string }> = ({ name }) => {
  const { storyId, refId } = useStorybookState();

  return (
    <>
      <div data-testid={`interactions-title-${name}`}>
        <InteractionsTitle />
      </div>
      <div data-testid={`interactions-${name}`}>
        <InteractionsPanel storyId={storyId} refId={refId} storyUrl="" />
      </div>
    </>
  );
};

const Debugged: FC<{ name: string }> = ({ name }) => (
  <section data-testid={`instance-${name}`}>
    <PreviewInstanceScope>
      <Story id={PLAY_STORY_ID} height={60} />
      <StockInteractions name={name} />
      <Probe name={name} globalKey="theme" parameterKey="layout" />
    </PreviewInstanceScope>
  </section>
);

const InteractionsBench: FC = () => (
  <>
    <Debugged name="A" />
    <Debugged name="B" />
    <ManagerContext.Provider value={playPageContext}>
      <StockInteractions name="page" />
    </ManagerContext.Provider>
  </>
);

// A tab title is always shown, and its panel mounts once the tab is first opened.
const LateTab: FC = () => {
  const { storyId, refId } = useStorybookState();
  const [isOpen, setOpen] = useState(false);

  return (
    <>
      <div data-testid="interactions-title-late">
        <InteractionsTitle />
      </div>
      <button type="button" onClick={() => setOpen(true)}>
        Open Interactions
      </button>
      {isOpen && (
        <div data-testid="interactions-late">
          <InteractionsPanel storyId={storyId} refId={refId} storyUrl="" />
        </div>
      )}
    </>
  );
};

const LateInteractions: FC = () => (
  <section data-testid="instance-late">
    <PreviewInstanceScope>
      <Story id={PLAY_STORY_ID} height={60} />
      <Probe name="late" globalKey="theme" parameterKey="layout" />
      <LateTab />
    </PreviewInstanceScope>
  </section>
);

const playLateInteractions = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const canvas = within(canvasElement);
  await waitFor(
    () => {
      expect(readMockPreview(getFrame(canvasElement, 'late')).playEnded).toBeDefined();
      expect(readProbe(canvasElement, 'late').rendered).toBe(1);
    },
    { timeout: 20_000 }
  );

  await userEvent.click(canvas.getByRole('button', { name: 'Open Interactions' }));

  const panel = canvas.getByTestId('interactions-late');
  await waitFor(() => {
    expect(within(panel).queryAllByTestId('icon-done')).toHaveLength(PLAY_STEPS);
    expect(within(panel).queryAllByTestId('icon-waiting')).toHaveLength(0);
    expect(within(panel).getByRole('img', { name: /Story status/ })).toHaveTextContent('Pass');
  });
  await expect(canvas.getByTestId('interactions-title-late')).toHaveTextContent(String(PLAY_STEPS));
};

// The stand-in preview has no input to type in, and steps back without loading its document again.
const playInteractions =
  ({ isReal }: { isReal: boolean }) =>
  async ({ canvasElement, step }: { canvasElement: HTMLElement; step: StepFunction }) => {
    const canvas = within(canvasElement);
    const panel = (name: string) => canvas.getByTestId(`interactions-${name}`);
    const count = (name: string, status: string) =>
      within(panel(name)).queryAllByTestId(`icon-${status}`).length;
    const readSteps = (name: string) => ({
      done: count(name, 'done'),
      waiting: count(name, 'waiting'),
      badge: within(panel(name)).queryByRole('img', { name: /Story status/ })?.textContent,
    });
    // A control is off while its frame plays up to the step it pauses at.
    const press = async (name: string, control: string | RegExp, index = 0) => {
      const getControl = () => within(panel(name)).getAllByRole('button', { name: control })[index];
      await waitFor(() => expect(getControl()).not.toHaveAttribute('aria-disabled', 'true'), {
        timeout: 15_000,
      });
      await userEvent.click(getControl());
    };
    const getValue = (frame: HTMLIFrameElement) =>
      (frame.contentDocument?.querySelector('[data-testid="value"]') as HTMLInputElement | null)
        ?.value;
    const expectValue = async (frame: HTMLIFrameElement, value: string) => {
      if (isReal) {
        await waitFor(() => expect(getValue(frame)).toBe(value));
      }
    };
    const played = { done: PLAY_STEPS, waiting: 0, badge: 'Pass' };
    const a = getFrame(canvasElement, 'A');
    const b = getFrame(canvasElement, 'B');

    await step('the panel of a frame lists the play of that frame', async () => {
      await waitFor(
        () => {
          expect(readSteps('A')).toEqual(played);
          expect(readSteps('B')).toEqual(played);
          expect(readProbe(canvasElement, 'A').rendered).toBeGreaterThan(0);
          expect(readProbe(canvasElement, 'B').rendered).toBeGreaterThan(0);
        },
        { timeout: 30_000 }
      );
      await expect(canvas.getByTestId('interactions-title-A')).toHaveTextContent(
        String(PLAY_STEPS)
      );
      await expect(canvas.getByTestId('interactions-title-B')).toHaveTextContent(
        String(PLAY_STEPS)
      );
      await expectValue(a, 'final value');
    });

    const bDocument = b.contentDocument;
    const beforeB = readProbe(canvasElement, 'B');

    await step('going to the start pauses that frame before its first step', async () => {
      await press('A', 'Go to start');

      await waitFor(() => expect(readSteps('A')).toMatchObject({ done: 0, waiting: PLAY_STEPS }));
      await expect(readSteps('B')).toEqual(played);
    });

    await step('going forward plays one step of that frame at a time', async () => {
      await press('A', 'Go forward');
      await waitFor(() => expect(readSteps('A')).toMatchObject({ done: 1, waiting: 2 }));
      await expectValue(a, 'initial value');
      await press('A', 'Go forward');
      await waitFor(() => expect(readSteps('A')).toMatchObject({ done: 2, waiting: 1 }));

      await expectValue(a, '');
      await expectValue(b, 'final value');
      await expect(readSteps('B')).toEqual(played);
    });

    if (isReal) {
      // A paused play cannot be stopped, so its frame loads its document again to replay it.
      const pressAndReload = async (control: string | RegExp) => {
        const before = a.contentDocument;
        await press('A', control);
        await waitFor(
          () => {
            expect(a.contentDocument).not.toBe(before);
            expect(getValue(a)).toBeDefined();
          },
          { timeout: 20_000 }
        );
      };

      await step(
        'going to an earlier step replays that frame up to the end of that step',
        async () => {
          await pressAndReload(/Go to interaction row/);

          await waitFor(() => expect(readSteps('A')).toMatchObject({ done: 1, waiting: 2 }), {
            timeout: 20_000,
          });
          await expectValue(a, 'initial value');
        }
      );

      await step('going back replays that frame up to the step before', async () => {
        await pressAndReload('Go back');

        await waitFor(
          () => expect(readSteps('A')).toMatchObject({ done: 0, waiting: PLAY_STEPS }),
          {
            timeout: 20_000,
          }
        );
        await expect(getValue(a)).not.toBe('initial value');
      });
    }

    await step('going to the end plays the rest of that frame', async () => {
      await press('A', 'Go to end');

      await waitFor(() => expect(readSteps('A')).toEqual(played), { timeout: 20_000 });
      await expectValue(a, 'final value');
    });

    await step('rerunning plays that frame again', async () => {
      const { rendered } = readProbe(canvasElement, 'A');
      await press('A', 'Rerun');

      await waitFor(
        () => expect(readProbe(canvasElement, 'A').rendered).toBeGreaterThan(rendered),
        {
          timeout: 20_000,
        }
      );
      await waitFor(() => expect(readSteps('A')).toEqual(played));
    });

    await step(
      'the other frame, its panel and the panel of the page stay as they were',
      async () => {
        await expect(readSteps('B')).toEqual(played);
        await expect(readProbe(canvasElement, 'B')).toEqual(beforeB);
        await expect(b.contentDocument).toBe(bDocument);
        await expectValue(b, 'final value');
        await expect(readSteps('page')).toMatchObject({ done: 0, waiting: 0 });
        await expect(canvas.getByTestId('interactions-title-page')).toHaveTextContent(
          /^Interactions$/
        );
        await expect(hostApi.emit).not.toHaveBeenCalled();
        await expect(onGlobalChannel).not.toHaveBeenCalled();
      }
    );
  };

const THEME_MENU = 'Global theme for components';

interface ToolsBenchProps {
  globalKey: string;
  items: { value: string; title: string }[];
  previewHref: (id: string) => string;
}

// The page has the globals and the menus of the frames, each at its first value.
const toolPageContext = ({ globalKey, items, previewHref }: ToolsBenchProps) => {
  const globals = { [globalKey]: items[0].value, outline: false, measureEnabled: false };
  const channel = getChannel();

  return {
    state: { storyId: STORY_ID, path: `/story/${STORY_ID}` },
    api: {
      ...hostApi,
      getGlobals: () => globals,
      getUserGlobals: () => globals,
      getGlobalTypes: () => ({
        [globalKey]: { description: THEME_MENU, toolbar: { title: 'Theme', items } },
      }),
      setAddonShortcut: async () => {},
      // The panel of the page hears what every addon hears, the calls of a named mock included.
      getStoryHrefs: (id: string) => ({ managerHref: '', previewHref: previewHref(id) }),
      getData: () => CANVAS_ENTRY,
      getCurrentStoryData: () => CANVAS_ENTRY,
      getCurrentParameter: () => undefined,
      on: (type: string, listener: () => void) => channel?.on(type, listener),
      off: (type: string, listener: () => void) => channel?.off(type, listener),
    },
  } as unknown as Combo;
};

const StockActions: FC<{ name: string }> = ({ name }) => (
  <>
    <div data-testid={`actions-title-${name}`}>
      <ActionsTitle />
    </div>
    <div data-testid={`actions-${name}`}>
      <ActionLogger active />
    </div>
  </>
);

const Tooled: FC<{ name: string; globalKey: string }> = ({ name, globalKey }) => (
  <section data-testid={`instance-${name}`}>
    <PreviewInstanceScope>
      <div data-testid={`toolbar-${name}`}>
        <FrameToolbar aria-label={`Tools of ${name}`} />
      </div>
      <Story id={STORY_ID} height={80} />
      <StockActions name={name} />
      <Probe name={name} globalKey={globalKey} parameterKey="layout" />
    </PreviewInstanceScope>
  </section>
);

const ToolsBench: FC<ToolsBenchProps> = (props) => {
  const { globalKey } = props;
  const [page] = useState(() => toolPageContext(props));

  return (
    <ManagerContext.Provider value={page}>
      <Tooled name="A" globalKey={globalKey} />
      <Tooled name="B" globalKey={globalKey} />
      <div data-testid="toolbar-page">
        <FrameToolbar aria-label="Tools of the page" />
      </div>
      <StockActions name="page" />
      <Probe name="page" globalKey={globalKey} parameterKey="layout" />
    </ManagerContext.Provider>
  );
};

interface ToolsPlayOptions {
  // The menu item to pick and the global it sets; every frame and the page start at `initial`.
  pick: string;
  picked: string;
  initial: string;
  hasTheme: (frame: HTMLIFrameElement) => boolean;
  hasOutline: (frame: HTMLIFrameElement) => boolean;
}

const playTools =
  ({ pick, picked, initial, hasTheme, hasOutline }: ToolsPlayOptions) =>
  async ({ canvasElement, step }: { canvasElement: HTMLElement; step: StepFunction }) => {
    const canvas = within(canvasElement);
    const read = (name: string) => readProbe(canvasElement, name);
    const toolbar = (name: string) => within(canvas.getByTestId(`toolbar-${name}`));
    const menu = (name: string) =>
      toolbar(name).getByRole('button', { name: new RegExp(THEME_MENU) });
    const outline = (name: string) => toolbar(name).getByRole('switch', { name: 'Outline tool' });
    const measure = (name: string) => toolbar(name).getByRole('switch', { name: 'Measure tool' });
    const actions = (name: string) => within(canvas.getByTestId(`actions-${name}`));
    const a = getFrame(canvasElement, 'A');
    const b = getFrame(canvasElement, 'B');
    const address = window.location.href;

    await step('the toolbar of a frame has the menus that frame declares', async () => {
      await waitFor(
        () => {
          expect(read('A')).toMatchObject({ global: initial, rendered: 1 });
          expect(read('B')).toMatchObject({ global: initial, rendered: 1 });
        },
        { timeout: 20_000 }
      );
      await expect(menu('A')).toHaveTextContent(initial);
      await expect(menu('B')).toHaveTextContent(initial);
      await expect(menu('page')).toHaveTextContent(initial);
      await expect(hasTheme(a)).toBe(false);
    });

    const aDocument = a.contentDocument;
    const bDocument = b.contentDocument;
    const beforeB = read('B');
    const beforePage = read('page');

    await step('picking a theme in it changes that frame, which keeps its document', async () => {
      await userEvent.click(menu('A'));
      const listbox = await screen.findByRole('listbox');
      await userEvent.click(within(listbox).getByRole('option', { name: pick }));

      await waitFor(() => expect(read('A')).toMatchObject({ global: picked, userGlobal: picked }));
      await waitFor(() => expect(hasTheme(a)).toBe(true));
      await expect(menu('A')).toHaveTextContent(pick);
      await expect(a.contentDocument).toBe(aDocument);
    });

    await step('its outline and measure tools switch that frame only', async () => {
      await userEvent.click(outline('A'));
      await userEvent.click(measure('A'));

      await waitFor(() => expect(outline('A')).toBeChecked());
      await waitFor(() => expect(measure('A')).toBeChecked());
      await waitFor(() => expect(hasOutline(a)).toBe(true));
      await expect(outline('B')).not.toBeChecked();
      await expect(measure('B')).not.toBeChecked();
      await expect(hasOutline(b)).toBe(false);
    });

    await step('an action in a frame is logged in the panel of that frame', async () => {
      const root = getRoot(a);
      (root.querySelector('button') ?? root).click();

      await waitFor(() => expect(actions('A').getByText('onClick')).toBeInTheDocument());
      await expect(canvas.getByTestId('actions-title-A')).toHaveTextContent('Actions1');
    });

    await step('the other frame, its tools and its panel stay as they were', async () => {
      await expect(menu('B')).toHaveTextContent(initial);
      await expect(hasTheme(b)).toBe(false);
      await expect(read('B')).toEqual(beforeB);
      await expect(b.contentDocument).toBe(bDocument);
      await expect(actions('B').queryByText('onClick')).toBeNull();
      await expect(canvas.getByTestId('actions-title-B')).toHaveTextContent(/^Actions$/);
    });

    await step('the toolbar, the panel and the address of the page did not move', async () => {
      await expect(menu('page')).toHaveTextContent(initial);
      await expect(outline('page')).not.toBeChecked();
      await expect(measure('page')).not.toBeChecked();
      await expect(read('page')).toEqual(beforePage);
      await expect(actions('page').queryByText('onClick')).toBeNull();
      await expect(hostApi.updateGlobals).not.toHaveBeenCalled();
      await expect(hostApi.emit).not.toHaveBeenCalled();
      await expect(onGlobalChannel).not.toHaveBeenCalled();
      await expect(window.location.href).toBe(address);
    });
  };

// One after the other, each in the frame the one before it left warm.
const HOLDERS = [
  { name: 'first', id: STORY_ID, args: { children: 'First' } },
  { name: 'second', id: STORY_ID, args: { children: 'Second' } },
  { name: 'third', id: PLAY_STORY_ID, args: undefined },
  { name: 'fourth', id: STORY_ID, args: { children: 'Fourth' } },
];

interface ReuseBenchProps {
  docgenService: () => DocgenService;
  previewHref: (id: string, args?: string) => string;
  // One scope and one set of panels for every holder, instead of one for each.
  shared: boolean;
  // A global the previews declare a toolbar menu for.
  globalKey?: string;
}

const reusePageContext = (previewHref: ReuseBenchProps['previewHref']) =>
  ({
    state: { path: '/settings/about' },
    api: {
      ...hostApi,
      // A warm frame takes the globals of the toolbar: it has none here.
      getUserGlobals: () => ({}),
      setAddonShortcut: async () => {},
      getStoryHrefs: (id: string, { queryParams }: HrefOptions = {}) => ({
        managerHref: '',
        previewHref: previewHref(id, queryParams?.args),
      }),
    },
  }) as unknown as Combo;

const StockPanels: FC<Pick<ReuseBenchProps, 'docgenService' | 'globalKey'>> = ({
  docgenService,
  globalKey = 'theme',
}) => (
  <>
    <div data-testid="toolbar-held">
      <FrameToolbar aria-label="Tools of the holder" />
    </div>
    <Probe name="held" globalKey={globalKey} parameterKey="__isArgsStory" />
    <div data-testid="controls-held">
      <ControlsPanel
        saveStory={saveStory}
        createStory={createStory}
        docgenService={docgenService()}
      />
    </div>
    <StockInteractions name="held" />
    <StockActions name="held" />
  </>
);

const PoolStats: FC = () => {
  const surface = useFrameSurface();
  const subscribe = useCallback(
    (listener: () => void) => surface?.pool.subscribe(listener) ?? (() => {}),
    [surface]
  );
  const stats = useSyncExternalStore(subscribe, () => surface?.pool.getStats());

  return <output data-testid="pool-stats">{JSON.stringify(stats)}</output>;
};

const ReuseBench: FC<ReuseBenchProps> = ({ docgenService, previewHref, shared, globalKey }) => {
  const [page] = useState(() => reusePageContext(previewHref));
  const [index, setIndex] = useState(0);
  const [isMounted, setMounted] = useState(true);
  const holder = HOLDERS[index];
  const story = isMounted && (
    <div data-testid="holder" data-holder={holder.name}>
      <Story key={holder.name} id={holder.id} args={holder.args} height={80} />
    </div>
  );
  const panels = <StockPanels docgenService={docgenService} globalKey={globalKey} />;

  return (
    <ManagerContext.Provider value={page}>
      <button type="button" onClick={() => setMounted(false)}>
        Unmount
      </button>
      <button
        type="button"
        onClick={() => {
          setIndex((current) => current + 1);
          setMounted(true);
        }}
      >
        Mount next
      </button>
      <PreviewFrameSurface>
        <PoolStats />
        {shared ? (
          <PreviewInstanceScope>
            {story}
            {panels}
          </PreviewInstanceScope>
        ) : (
          isMounted && (
            <PreviewInstanceScope key={holder.name}>
              {story}
              {panels}
            </PreviewInstanceScope>
          )
        )}
      </PreviewFrameSurface>
    </ManagerContext.Provider>
  );
};

const playReuse =
  ({ shared }: { shared: boolean }) =>
  async ({ canvasElement, step }: { canvasElement: HTMLElement; step: StepFunction }) => {
    const canvas = within(canvasElement);
    const controls = () => canvas.getByTestId('controls-held');
    const getControl = () =>
      controls().querySelector('textarea[name="children"]') as HTMLTextAreaElement | null;
    const actions = () => within(canvas.getByTestId('actions-held'));
    const readSteps = () => {
      const panel = within(canvas.getByTestId('interactions-held'));
      return {
        done: panel.queryAllByTestId('icon-done').length,
        waiting: panel.queryAllByTestId('icon-waiting').length,
        hasPassed: panel.queryByRole('img', { name: /Story status/ })?.textContent === 'Pass',
      };
    };
    const noSteps = { done: 0, waiting: 0 };
    // The frame the holder shows, once it is revealed for the story of that holder.
    const getShownFrame = (name: string) =>
      waitFor(
        () => {
          const slot = canvasElement.querySelector<HTMLElement>(
            `[data-holder="${name}"] [data-preview-frame-slot]`
          );
          expect(slot).toHaveAttribute('data-frame-state', 'shown');
          return document.getElementById(slot?.dataset.frameId ?? '') as HTMLIFrameElement;
        },
        { timeout: 20_000 }
      );
    const first = await getShownFrame('first');
    await waitFor(() => expect(getRoot(first)).toHaveTextContent('First'), { timeout: 20_000 });
    const firstDocument = first.contentDocument;

    const expectTheSameFrame = async (name: string) => {
      await expect(await getShownFrame(name)).toBe(first);
      await expect(first.contentDocument).toBe(firstDocument);
    };
    // What the document said once, when it booted and when it prepared the story.
    const expectWhatTheFrameDeclares = async () => {
      await waitFor(() =>
        expect(readProbe(canvasElement, 'held')).toMatchObject({
          hasGlobalType: true,
          parameter: true,
        })
      );
      await expect(
        within(canvas.getByTestId('toolbar-held')).getByRole('button', {
          name: new RegExp(THEME_MENU),
        })
      ).toBeInTheDocument();
    };
    const handOver = async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
      // A frame is warm for the next holder once its last render ended.
      await waitFor(
        () =>
          expect(JSON.parse(canvas.getByTestId('pool-stats').textContent ?? '{}')).toMatchObject({
            total: 1,
            parked: 1,
          }),
        { timeout: 20_000 }
      );
      if (shared) {
        // The panels stay, bound to no frame.
        await waitFor(() => expect(getControl()).toBeNull());
        await expect(readSteps()).toEqual({ ...noSteps, hasPassed: false });
        await expect(canvas.getByTestId('interactions-title-held')).toHaveTextContent(
          /^Interactions$/
        );
      }
      await userEvent.click(canvas.getByRole('button', { name: 'Mount next' }));
    };

    await step('the first holder edits its story and logs an action', async () => {
      await waitFor(() => expect(getControl()).toHaveValue('First'), { timeout: 20_000 });
      await expectWhatTheFrameDeclares();
      await userEvent.clear(getControl() as HTMLElement);
      await userEvent.type(getControl() as HTMLElement, 'Edited by first');
      await waitFor(() => expect(getRoot(first)).toHaveTextContent('Edited by first'));

      const root = getRoot(first);
      (root.querySelector('button') ?? root).click();
      await waitFor(() => expect(actions().getByText('onClick')).toBeInTheDocument());
      await expect(canvas.getByTestId('actions-title-held')).toHaveTextContent('Actions1');
    });

    await step('a second holder of that story has its own args and an empty log', async () => {
      await handOver();
      await expectTheSameFrame('second');

      await waitFor(() => expect(getControl()).toHaveValue('Second'));
      await expectWhatTheFrameDeclares();
      await waitFor(() => expect(getRoot(first)).toHaveTextContent('Second'));
      await expect(getRoot(first)).not.toHaveTextContent('Edited by first');
      await expect(actions().queryByText('onClick')).toBeNull();
      await expect(canvas.getByTestId('actions-title-held')).toHaveTextContent(/^Actions$/);
      await expect(readSteps()).toMatchObject(noSteps);
    });

    await step('a holder of a story that plays lists that play', async () => {
      await handOver();
      await expectTheSameFrame('third');

      await waitFor(
        () => expect(readSteps()).toEqual({ done: PLAY_STEPS, waiting: 0, hasPassed: true }),
        { timeout: 20_000 }
      );
      await expect(canvas.getByTestId('interactions-title-held')).toHaveTextContent(
        String(PLAY_STEPS)
      );
      await expect(within(controls()).queryByDisplayValue(/Second|Edited by first/)).toBeNull();
    });

    await step('the holder after it lists nothing of that play', async () => {
      await handOver();
      await expectTheSameFrame('fourth');

      await waitFor(() => expect(getControl()).toHaveValue('Fourth'));
      await expectWhatTheFrameDeclares();
      await waitFor(() => expect(getRoot(first)).toHaveTextContent('Fourth'));
      await expect(readSteps()).toMatchObject(noSteps);
      await expect(canvas.getByTestId('interactions-title-held')).toHaveTextContent(
        /^Interactions$/
      );
      await expect(actions().queryByText('onClick')).toBeNull();
    });

    await step('nothing went through the page', async () => {
      await expect(hostApi.updateStoryArgs).not.toHaveBeenCalled();
      await expect(hostApi.resetStoryArgs).not.toHaveBeenCalled();
      await expect(hostApi.emit).not.toHaveBeenCalled();
      await expect(onGlobalChannel).not.toHaveBeenCalled();
    });
  };

const mockReuseHref = (id: string, args?: string) =>
  `${getMockPreviewUrl()}#id=${id}&steps=${PLAY_STEPS}&only=${PLAY_STORY_ID}${args ? `&args=${args}` : ''}`;
const realReuseHref = (id: string, args?: string) =>
  `iframe.html?id=${id}&viewMode=story${args ? `&args=${args}` : ''}`;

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

/** The stock Controls panel in two scopes over one story: each edits and resets its own frame. */
export const ControlsOfTwoFrames = meta.story({
  render: () => <ControlsBench docgenService={() => mockDocgenService} />,
  beforeEach: () => {
    queryDocgen.mockClear();
    hostApi.getStoryHrefs.mockImplementation((id: string, { queryParams }: HrefOptions = {}) => ({
      managerHref: '',
      previewHref: `${getMockPreviewUrl()}#id=${id}${queryParams?.args ? `&args=${queryParams.args}` : ''}`,
    }));
  },
  play: playControls,
});

/** The same, over real previews and the docgen service of the Storybook this story is shown in. */
export const ControlsOfTwoRealPreviews = meta.story({
  tags: ['!vitest'],
  render: () => (
    <ControlsBench docgenService={() => getService('core/docgen', { internal: true })} />
  ),
  beforeEach: () => {
    hostApi.getStoryHrefs.mockImplementation((id: string, { queryParams }: HrefOptions = {}) => ({
      managerHref: '',
      previewHref: `iframe.html?id=${id}&viewMode=story${queryParams?.args ? `&args=${queryParams.args}` : ''}`,
    }));
  },
  play: playControls,
});

/** The stock Interactions panel in two scopes over one story: each debugs its own frame. */
export const InteractionsOfTwoFrames = meta.story({
  render: () => <InteractionsBench />,
  beforeEach: () => {
    hostApi.getStoryHrefs.mockImplementation((id: string) => ({
      managerHref: '',
      previewHref: `${getMockPreviewUrl()}#id=${id}&steps=${PLAY_STEPS}`,
    }));
  },
  play: playInteractions({ isReal: false }),
});

/** An Interactions panel that mounts after its frame played lists the whole play. */
export const InteractionsOpenedAfterThePlay = meta.story({
  render: () => <LateInteractions />,
  beforeEach: () => {
    hostApi.getStoryHrefs.mockImplementation((id: string) => ({
      managerHref: '',
      previewHref: `${getMockPreviewUrl()}#id=${id}&steps=${PLAY_STEPS}`,
    }));
  },
  play: playLateInteractions,
});

const onTestChannel = fn().mockName('test channel of the page');

/** A play that ends unlike the test run of its story is reported on the channel of the page. */
export const InteractionsUnlikeTheTestRun = meta.story({
  render: () => <Debugged name="A" />,
  beforeEach: () => {
    hostApi.getStoryHrefs.mockImplementation((id: string) => ({
      managerHref: '',
      previewHref: `${getMockPreviewUrl()}#id=${id}&steps=${PLAY_STEPS}`,
    }));
    onTestChannel.mockClear();
    addons.getChannel().on(STORYBOOK_ADDON_TEST_CHANNEL, onTestChannel);
    internal_fullStatusStore.set([
      {
        storyId: PLAY_STORY_ID,
        typeId: STATUS_TYPE_ID_COMPONENT_TEST,
        value: 'status-value:error',
        title: 'Component tests',
        description: '',
        data: { testRunId: 'run' },
      },
    ]);
    return () => {
      internal_fullStatusStore.unset([PLAY_STORY_ID]);
      addons.getChannel().off(STORYBOOK_ADDON_TEST_CHANNEL, onTestChannel);
    };
  },
  play: async () => {
    await waitFor(
      () =>
        expect(onTestChannel).toHaveBeenCalledWith({
          type: 'test-discrepancy',
          payload: {
            browserStatus: 'PASS',
            cliStatus: 'FAIL',
            storyId: PLAY_STORY_ID,
            testRunId: 'run',
          },
        }),
      { timeout: 20_000 }
    );
  },
});

/** The same over real previews, where stepping back makes the frame load its document again. */
export const InteractionsOfTwoRealPreviews = meta.story({
  tags: ['!vitest'],
  render: () => <InteractionsBench />,
  beforeEach: () => {
    hostApi.getStoryHrefs.mockImplementation((id: string) => ({
      managerHref: '',
      previewHref: `iframe.html?id=${id}&viewMode=story`,
    }));
  },
  play: playInteractions({ isReal: true }),
});

/** The stock toolbar tools and Actions panel in two scopes: each sets and logs its own frame. */
export const ToolsAndActionsOfTwoFrames = meta.story({
  render: () => (
    <ToolsBench
      globalKey="theme"
      items={[
        { value: 'light', title: 'light' },
        { value: 'dark', title: 'dark' },
      ]}
      previewHref={(id) => `${getMockPreviewUrl()}#id=${id}`}
    />
  ),
  play: playTools({
    pick: 'dark',
    picked: 'dark',
    initial: 'light',
    hasTheme: (frame) => readMockPreview(frame).globals?.theme === 'dark',
    hasOutline: (frame) => readMockPreview(frame).globals?.outline === true,
  }),
});

/** The same over real previews: the theme decorator and the outline styles of one document. */
export const ToolsAndActionsOfTwoRealPreviews = meta.story({
  tags: ['!vitest'],
  render: () => (
    <ToolsBench
      globalKey="sb_theme"
      items={[
        { value: 'light', title: 'light' },
        { value: 'side-by-side', title: 'side by side' },
      ]}
      previewHref={(id) => `iframe.html?id=${id}&viewMode=story`}
    />
  ),
  play: playTools({
    pick: 'side by side',
    picked: 'side-by-side',
    initial: 'light',
    hasTheme: (frame) => !!frame.contentDocument?.querySelector('[data-side="right"]'),
    hasOutline: (frame) => !!frame.contentDocument?.getElementById('addon-outline'),
  }),
});

/** Holders that follow each other in one warm frame, each in a scope: none sees the one before. */
export const PanelsOfAReusedFrame = meta.story({
  render: () => (
    <ReuseBench
      docgenService={() => mockDocgenService}
      previewHref={mockReuseHref}
      shared={false}
    />
  ),
  play: playReuse({ shared: false }),
});

/** The same with one scope and one set of panels, which start over with every holder. */
export const PanelsFollowAReusedFrame = meta.story({
  render: () => (
    <ReuseBench docgenService={() => mockDocgenService} previewHref={mockReuseHref} shared />
  ),
  play: playReuse({ shared: true }),
});

export const NestedStepsOfAReusedFrame = meta.story({
  render: () => (
    <ReuseBench
      docgenService={() => mockDocgenService}
      previewHref={(id) => `${getMockPreviewUrl()}#id=${id}&steps=2&nested`}
      shared
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const panel = within(canvas.getByTestId('interactions-held'));
    const nested = { name: /Interaction row: click/ };
    const toggle = { name: 'Collapse nested interaction steps for Setup' };
    const frame = () =>
      canvas
        .getByTestId('holder')
        .querySelector('[data-preview-frame-slot]')
        ?.getAttribute('data-frame-id');
    await panel.findByRole('button', nested);
    const first = frame();
    await expect(first).toBeTruthy();
    await userEvent.click(panel.getByRole('button', toggle));
    await waitFor(() => expect(panel.queryByRole('button', nested)).toBeNull());
    await expect(canvas.getByTestId('interactions-title-held')).toHaveTextContent('Interactions1');

    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
    await waitFor(() =>
      expect(JSON.parse(canvas.getByTestId('pool-stats').textContent ?? '{}')).toMatchObject({
        parked: 1,
      })
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Mount next' }));

    await panel.findByText('Setup');
    await expect(frame()).toBe(first);
    await expect(panel.getByRole('button', toggle)).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByRole('button', nested)).toBeVisible();
  },
});

/** A frame that still has the story of the holder before does not prepare it for the next one. */
export const PanelsOfAFrameThatKeptItsStory = meta.story({
  render: () => (
    <ReuseBench
      docgenService={() => mockDocgenService}
      previewHref={(id, args) => `${mockReuseHref(id, args)}&deaf=${UNSELECT_STORY}`}
      shared={false}
    />
  ),
  play: playReuse({ shared: false }),
});

/** Both, over real previews and the docgen service of the Storybook this story is shown in. */
export const PanelsOfAReusedRealPreview = meta.story({
  tags: ['!vitest'],
  render: () => (
    <ReuseBench
      docgenService={() => getService('core/docgen', { internal: true })}
      previewHref={realReuseHref}
      shared={false}
      globalKey="sb_theme"
    />
  ),
  play: playReuse({ shared: false }),
});

export const PanelsFollowAReusedRealPreview = meta.story({
  tags: ['!vitest'],
  render: () => (
    <ReuseBench
      docgenService={() => getService('core/docgen', { internal: true })}
      previewHref={realReuseHref}
      shared
      globalKey="sb_theme"
    />
  ),
  play: playReuse({ shared: true }),
});
