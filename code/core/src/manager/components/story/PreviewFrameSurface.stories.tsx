import React, {
  type FC,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
} from 'react';

import { SET_GLOBALS } from 'storybook/internal/core-events';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import preview from '../../../../../.storybook/preview.tsx';
import {
  deliverToPreviewFrame,
  getPreviewFrame,
  hasPreviewFrameSender,
} from '../../../channels/postmessage/frames.ts';
import { PostMessageTransport } from '../../../channels/postmessage/index.ts';
import { clearSpareCanvasFrames, listSpareCanvasFrames } from '../preview/utils/canvasSeat.ts';
import {
  type FramePlacement,
  PreviewFrameSurface,
  useFrameSurface,
} from './PreviewFrameSurface.tsx';
import { Story } from './Story.tsx';
import { getMockPreviewUrl, readMockPreview } from './mockPreview.ts';

const STORY_A = 'button-component--base';
const STORY_B = 'button-component--variants';
const STORY_C = 'button-component--sizes';
// Stories whose stand-in preview stays in its rendering phase for a while.
const STORY_HELD = 'button-component--held';
const STORY_SLOW = 'button-component--slow';
const HOLD_MS: Record<string, number> = { [STORY_HELD]: 500, [STORY_SLOW]: 3000 };
// Stories whose stand-in preview has a play function.
const STORY_PLAYS = 'button-component--plays';
const STORY_PLAYS_TOO = 'button-component--plays-too';
const STORY_PLAYS_LONG = 'button-component--plays-long';
const PLAY_MS: Record<string, number> = {
  [STORY_PLAYS]: 300,
  [STORY_PLAYS_TOO]: 300,
  [STORY_PLAYS_LONG]: 3000,
};
const TOOLBAR_GLOBALS = { theme: 'dark' };
const REF_ID = 'composed';
// A composed Storybook whose preview answers no request to reset args.
const OLD_REF_PREFIX = 'old-';
let oldRefCount = 0;

type HrefOptions = { queryParams?: { args?: string; globals?: string }; refId?: string };

const getStoryHrefs = fn((id: string, { queryParams, refId }: HrefOptions = {}) => ({
  managerHref: '',
  previewHref: [
    `${getMockPreviewUrl()}#id=${id}`,
    queryParams?.args ? `&args=${queryParams.args}` : '',
    queryParams?.globals ? `&globals=${queryParams.globals}` : '',
    HOLD_MS[id] ? `&hold=${HOLD_MS[id]}` : '',
    PLAY_MS[id] ? `&play=${PLAY_MS[id]}` : '',
    refId ? `&refId=${refId}` : '',
    refId?.startsWith(OLD_REF_PREFIX) ? '&legacy=1&deaf=resetStoryArgs' : '',
  ].join(''),
})).mockName('api::getStoryHrefs');

const isKnownRef = (id: string | symbol) =>
  typeof id === 'string' && (id === REF_ID || id.startsWith(OLD_REF_PREFIX));
const refs = new Proxy(
  {},
  {
    get: (_target, id) => (isKnownRef(id) ? { id } : undefined),
    has: (_target, id) => isKnownRef(id),
  }
);

const managerContext: any = {
  state: {},
  api: { getStoryHrefs, getUserGlobals: () => TOOLBAR_GLOBALS, getRefs: () => refs },
};

// Story tests have no channel transport of their own; a running Storybook has the preview's.
const ensureTransport = () => {
  if (!hasPreviewFrameSender()) {
    new PostMessageTransport({ page: 'manager' }).setHandler(() => {});
  }
};

const PoolStats: FC = () => {
  const surface = useFrameSurface();
  const subscribe = useCallback(
    (listener: () => void) => surface?.pool.subscribe(listener) ?? (() => {}),
    [surface]
  );
  const stats = useSyncExternalStore(subscribe, () => surface?.pool.getStats());

  return <output data-testid="pool-stats">{JSON.stringify(stats)}</output>;
};

// Counts, from the first frame on, how many frames were in the document without having loaded.
const watchBoots = (element: HTMLElement | null) => {
  if (!element || element.dataset.maxBooting) {
    return;
  }
  const loaded = new WeakSet<EventTarget>();
  const measure = () => {
    const booting = Array.from(element.querySelectorAll('iframe')).filter(
      (frame) => !loaded.has(frame)
    ).length;
    element.dataset.maxBooting = String(Math.max(Number(element.dataset.maxBooting), booting));
  };
  element.dataset.maxBooting = '0';
  element.addEventListener('load', (event) => event.target && loaded.add(event.target), true);
  new MutationObserver(measure).observe(element, { childList: true, subtree: true });
};

const Holder: FC<{ name: string; children: ReactNode }> = ({ name, children }) => (
  <section data-testid={`holder-${name}`} style={{ marginBottom: 8 }}>
    {children}
  </section>
);

// Set by `parameters.framePlacement`; without it the surface picks what the browser supports.
const PlacementContext = createContext<FramePlacement | undefined>(undefined);

const Bench: FC<{ maxFrames?: number; children: ReactNode }> = ({ maxFrames, children }) => (
  <div ref={watchBoots} data-testid="bench">
    <PreviewFrameSurface maxFrames={maxFrames} placement={useContext(PlacementContext)}>
      <PoolStats />
      {children}
    </PreviewFrameSurface>
  </div>
);

const SwapBench: FC<{ first: ReactNode; second: ReactNode }> = ({ first, second }) => {
  const [shown, setShown] = useState<'first' | 'none' | 'second'>('first');

  return (
    <Bench>
      <button type="button" onClick={() => setShown('none')}>
        Unmount
      </button>
      <button type="button" onClick={() => setShown('second')}>
        Mount second
      </button>
      {shown === 'first' && <Holder name="first">{first}</Holder>}
      {shown === 'second' && <Holder name="second">{second}</Holder>}
    </Bench>
  );
};

const SwitchingBench: FC = () => {
  const [id, setId] = useState(STORY_A);
  const [label, setLabel] = useState('First');

  return (
    <Bench>
      <button
        type="button"
        onClick={() => {
          setId(STORY_B);
          setLabel('Second');
        }}
      >
        Switch story
      </button>
      <Holder name="switching">
        <Story id={id} args={{ children: label }} height={120} />
      </Holder>
    </Bench>
  );
};

const LayoutBench: FC = () => {
  const [height, setHeight] = useState(120);
  const [hasSibling, setHasSibling] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setHeight(200)}>
        Resize
      </button>
      <button type="button" onClick={() => setHasSibling(true)}>
        Insert sibling
      </button>
      <button type="button" onClick={() => setIsCollapsed((value) => !value)}>
        Toggle collapse
      </button>
      <div data-testid="scroller" style={{ height: 260, overflow: 'auto', padding: 12 }}>
        <Bench>
          {hasSibling && <div style={{ height: 70 }}>Inserted</div>}
          <div style={{ height: 150 }}>Above</div>
          <div style={{ display: isCollapsed ? 'none' : 'block', margin: '0 30px' }}>
            <Holder name="moving">
              <Story id={STORY_A} height={height} />
            </Holder>
          </div>
          <div style={{ height: 400 }}>Below</div>
        </Bench>
      </div>
    </>
  );
};

const ReturnBench: FC = () => {
  const [label, setLabel] = useState('First');

  return (
    <>
      <button type="button" onClick={() => setLabel('Second')}>
        Change label
      </button>
      <div data-testid="scroller" style={{ height: 200, overflow: 'auto' }}>
        <Bench>
          <Holder name="returning">
            <Story id={STORY_SLOW} args={{ children: label }} height={100} />
          </Holder>
          <div style={{ height: 2000 }}>Below</div>
        </Bench>
      </div>
    </>
  );
};

const ScaledBench: FC<{ name: string; style: React.CSSProperties }> = ({ name, style }) => (
  <div style={{ ...style, width: 400, marginBottom: 12 }}>
    <Bench>
      <div style={{ height: 30 }}>Above</div>
      <div style={{ margin: '0 30px' }}>
        <Holder name={name}>
          <Story id={STORY_A} height={100} />
        </Holder>
      </div>
    </Bench>
  </div>
);

const UnknownRefBench: FC = () => {
  const [error, setError] = useState<string>();

  return (
    <Bench maxFrames={1}>
      <output data-testid="unknown-ref-error">{error}</output>
      <Holder name="unknown">
        <Story
          id={STORY_A}
          refId="gone"
          height={60}
          onStateChange={(state) => setError(state.error)}
        />
      </Holder>
      <Holder name="known">
        <Story id={STORY_B} height={60} />
      </Holder>
    </Bench>
  );
};

const QueueBench: FC = () => {
  const [hasFirst, setHasFirst] = useState(true);

  return (
    <Bench maxFrames={2}>
      <button type="button" onClick={() => setHasFirst(false)}>
        Unmount first
      </button>
      {hasFirst && (
        <Holder name="one">
          <Story id={STORY_A} height={80} />
        </Holder>
      )}
      <Holder name="two">
        <Story id={STORY_B} height={80} />
      </Holder>
      <Holder name="three">
        <Story id={STORY_C} args={{ children: 'Third' }} height={80} />
      </Holder>
    </Bench>
  );
};

const meta = preview.meta({
  component: PreviewFrameSurface,
  decorators: [
    (StoryFn, { parameters }) => (
      <ManagerContext.Provider value={managerContext}>
        <PlacementContext.Provider value={parameters.framePlacement}>
          <StoryFn />
        </PlacementContext.Provider>
      </ManagerContext.Provider>
    ),
  ],
  beforeEach: ensureTransport,
  parameters: {
    chromatic: { disableSnapshot: true },
  },
});

const getSlot = (canvasElement: HTMLElement, name: string) =>
  within(canvasElement)
    .getByTestId(`holder-${name}`)
    .querySelector<HTMLElement>('[data-preview-frame-slot]') as HTMLElement;

// Every frame of the surfaces in the canvas: shown ones, and spare ones wherever they wait.
const getLayerFrames = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-preview-frame-surface]')).flatMap(
    (surface) => [
      ...surface.querySelectorAll<HTMLIFrameElement>('iframe'),
      ...document.querySelectorAll<HTMLIFrameElement>(
        `[data-preview-frame-parking="${surface.dataset.previewFrameSurface}"] iframe`
      ),
    ]
  );

/** The frame a holder shows, once it is revealed and rendered `storyId`. */
const getShownFrame = (canvasElement: HTMLElement, name: string, storyId: string) =>
  waitFor(() => {
    const slot = getSlot(canvasElement, name);
    expect(slot).toHaveAttribute('data-frame-state', 'shown');
    const frame = document.getElementById(slot.dataset.frameId ?? '') as HTMLIFrameElement;
    expect(frame).toHaveAttribute('data-frame-state', 'shown');
    expect(readMockPreview(frame).story).toBe(storyId);
    return frame;
  });

const getStats = (canvasElement: HTMLElement) =>
  JSON.parse(within(canvasElement).getByTestId('pool-stats').textContent ?? '{}');

const mark = (frame: HTMLIFrameElement) => {
  Object.assign(frame.contentWindow as object, { poolMarker: frame.id });
};
const getMark = (frame: HTMLIFrameElement) =>
  (frame.contentWindow as { poolMarker?: string } | null)?.poolMarker;

const onSecondStoryChange = fn();

/** A story mounted after another one was unmounted takes over its document. */
export const ReusesAWarmFrame = meta.story({
  render: () => (
    <SwapBench
      first={<Story id={STORY_A} args={{ children: 'First' }} globals={{ locale: 'fr' }} />}
      second={<Story id={STORY_C} onStateChange={onSecondStoryChange} />}
    />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const first = await getShownFrame(canvasElement, 'first', STORY_A);

    await step('a new frame boots with the args and globals of its holder', async () => {
      await expect(getSlot(canvasElement, 'first')).toHaveAttribute('data-frame-reused', 'false');
      await expect(first.getAttribute('src')).toContain(
        `#id=${STORY_A}&args=children:First&globals=locale:fr`
      );
      await expect(readMockPreview(first)).toMatchObject({
        args: { children: 'First', size: 'medium' },
        globals: { theme: 'light', locale: 'fr' },
      });
      await expect(first).not.toHaveAttribute('data-is-storybook');
      await expect(getPreviewFrame(first.id)).toMatchObject({ kind: 'instance', mode: 'live' });
      await expect(getPreviewFrame(first.id)?.element).toBe(first);
      mark(first);
    });

    await step('the released frame is parked: hidden and out of the tab order', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));

      await waitFor(() => expect(first).toHaveAttribute('data-frame-state', 'parked'));
      await expect(first.isConnected).toBe(true);
      await expect(getComputedStyle(first).visibility).toBe('hidden');
      await expect(getComputedStyle(first).pointerEvents).toBe('none');
      await expect(first.tabIndex).toBe(-1);
      await expect(first).toHaveAttribute('aria-hidden', 'true');
      await waitFor(() => expect(getStats(canvasElement)).toMatchObject({ total: 1, parked: 1 }));
    });

    await step('the next story takes the parked frame and its document', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Mount second' }));

      const second = await getShownFrame(canvasElement, 'second', STORY_C);
      await expect(second).toBe(first);
      await expect(getMark(second)).toBe(first.id);
      await expect(getSlot(canvasElement, 'second')).toHaveAttribute('data-frame-reused', 'true');
      await expect(getLayerFrames(canvasElement)).toHaveLength(1);
      await expect(second.title).toBe(STORY_C);
      await expect(second).not.toHaveAttribute('aria-hidden');
      await expect(getComputedStyle(second).visibility).toBe('visible');
    });

    await step('it shows the new story with initial args and the toolbar globals', async () => {
      const second = await getShownFrame(canvasElement, 'second', STORY_C);

      await expect(readMockPreview(second)).toMatchObject({
        story: STORY_C,
        args: { children: 'Button', size: 'medium' },
        globals: { theme: 'dark', locale: 'en' },
      });
    });

    await step(
      'a hot update from the original preview keeps the second story on screen',
      async () => {
        const globals = { ...TOOLBAR_GLOBALS, locale: 'es' };
        deliverToPreviewFrame(
          first.id,
          { type: SET_GLOBALS, from: 'preview', args: [{ globals }] },
          {}
        );

        await expect(onSecondStoryChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ globals, args: { children: 'Button', size: 'medium' } })
        );
        await expect(first).toHaveAttribute('data-frame-state', 'shown');
      }
    );
  },
});

/** A second holder of the same story does not see what the first one did to it. */
export const SecondHolderGetsItsOwnArgs = meta.story({
  render: () => (
    <SwapBench
      first={<Story id={STORY_A} args={{ children: 'First', size: 'small' }} />}
      second={<Story id={STORY_A} args={{ size: 'large' }} />}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await getShownFrame(canvasElement, 'first', STORY_A);
    await expect(readMockPreview(first).args).toEqual({ children: 'First', size: 'small' });
    const { mounts } = readMockPreview(first);
    mark(first);

    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
    await waitFor(() => expect(first).toHaveAttribute('data-frame-state', 'parked'));
    await userEvent.click(canvas.getByRole('button', { name: 'Mount second' }));

    const second = await getShownFrame(canvasElement, 'second', STORY_A);
    await expect(second).toBe(first);
    await expect(getMark(second)).toBe(first.id);
    await waitFor(() =>
      expect(readMockPreview(second).args).toEqual({ children: 'Button', size: 'large' })
    );
    await expect(readMockPreview(second).mounts).toBe((mounts ?? 0) + 1);
  },
});

/** A new story id reaches the frame a live story already has. */
export const ChangesStoryInTheSameDocument = meta.story({
  render: () => <SwitchingBench />,
  play: async ({ canvasElement }) => {
    const before = await getShownFrame(canvasElement, 'switching', STORY_A);
    mark(before);

    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Switch story' }));

    const after = await getShownFrame(canvasElement, 'switching', STORY_B);
    await expect(after).toBe(before);
    await expect(getMark(after)).toBe(before.id);
    await expect(after.getAttribute('src')).toContain(`#id=${STORY_A}`);
    await expect(readMockPreview(after).args).toEqual({ children: 'Second', size: 'medium' });
    await expect(getLayerFrames(canvasElement)).toHaveLength(1);
  },
});

/** In a layer, the frame stays over its slot when the page scrolls or its layout changes. */
export const FollowsItsSlot = meta.story({
  parameters: { framePlacement: 'layer' },
  render: () => <LayoutBench />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const frame = await getShownFrame(canvasElement, 'moving', STORY_A);
    const slot = getSlot(canvasElement, 'moving');
    const expectFrameOverSlot = () =>
      waitFor(() => {
        const frameRect = frame.getBoundingClientRect();
        const slotRect = slot.getBoundingClientRect();
        expect(slotRect.width).toBeGreaterThan(0);
        expect(frameRect.left).toBeCloseTo(slotRect.left, 0);
        expect(frameRect.top).toBeCloseTo(slotRect.top, 0);
        expect(frameRect.width).toBeCloseTo(slotRect.width, 0);
        expect(frameRect.height).toBeCloseTo(slotRect.height, 0);
      });

    await step('on mount', expectFrameOverSlot);

    await step('after a scroll', async () => {
      const before = slot.getBoundingClientRect().top;
      canvas.getByTestId('scroller').scrollTop = 90;
      await waitFor(() => expect(slot.getBoundingClientRect().top).toBeCloseTo(before - 90, 0));
      await expectFrameOverSlot();
    });

    await step('after a resize', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Resize' }));
      await waitFor(() => expect(slot.getBoundingClientRect().height).toBe(200));
      await expectFrameOverSlot();
    });

    await step('after a sibling is inserted above it', async () => {
      const before = slot.offsetTop;
      await userEvent.click(canvas.getByRole('button', { name: 'Insert sibling' }));
      await waitFor(() => expect(slot.offsetTop).toBe(before + 70));
      await expectFrameOverSlot();
    });

    await step('a slot without size hides its frame and keeps its size', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Toggle collapse' }));
      await waitFor(() => expect(getComputedStyle(frame).visibility).toBe('hidden'));
      await expect(frame.getBoundingClientRect().height).toBe(200);

      await userEvent.click(canvas.getByRole('button', { name: 'Toggle collapse' }));
      await waitFor(() => expect(getComputedStyle(frame).visibility).toBe('visible'));
      await expectFrameOverSlot();
    });
  },
});

/** Frames boot through the scheduler the review thumbnails use: three at a time. */
export const BootsThreeAtATime = meta.story({
  render: () => (
    <Bench>
      {['one', 'two', 'three', 'four', 'five', 'six'].map((name) => (
        <Holder key={name} name={name}>
          <Story id={`button-component--${name}`} height={40} />
        </Holder>
      ))}
    </Bench>
  ),
  play: async ({ canvasElement }) => {
    await Promise.all(
      ['one', 'two', 'three', 'four', 'five', 'six'].map((name) =>
        getShownFrame(canvasElement, name, `button-component--${name}`)
      )
    );

    const frames = getLayerFrames(canvasElement);
    await expect(frames).toHaveLength(6);
    await expect(new Set(frames.map((frame) => frame.id)).size).toBe(6);
    frames.forEach((frame) => expect(frame).not.toHaveAttribute('data-is-storybook'));
    const maxBooting = Number(within(canvasElement).getByTestId('bench').dataset.maxBooting);
    await expect(maxBooting).toBeGreaterThan(0);
    await expect(maxBooting).toBeLessThanOrEqual(3);
    await waitFor(() =>
      expect(getStats(canvasElement)).toEqual({
        total: 6,
        leased: 6,
        parked: 0,
        booting: 0,
        queued: 0,
      })
    );
  },
});

/** Mounting twice, as React's strict mode does, still gives each story one frame. */
export const OneFrameInStrictMode = meta.story({
  render: () => (
    <React.StrictMode>
      <Bench>
        <Holder name="strict">
          <Story id={STORY_A} args={{ children: 'Strict' }} height={80} />
        </Holder>
      </Bench>
    </React.StrictMode>
  ),
  play: async ({ canvasElement }) => {
    const frame = await getShownFrame(canvasElement, 'strict', STORY_A);

    await expect(getLayerFrames(canvasElement)).toEqual([frame]);
    await expect(getSlot(canvasElement, 'strict')).toHaveAttribute('data-frame-reused', 'false');
    await expect(readMockPreview(frame)).toMatchObject({ args: { children: 'Strict' }, mounts: 1 });
    await waitFor(() =>
      expect(getStats(canvasElement)).toEqual({
        total: 1,
        leased: 1,
        parked: 0,
        booting: 0,
        queued: 0,
      })
    );
  },
});

/** Above the cap a story waits for a frame, and gets the first one that is released. */
export const QueuesAboveTheCap = meta.story({
  render: () => <QueueBench />,
  play: async ({ canvasElement }) => {
    const one = await getShownFrame(canvasElement, 'one', STORY_A);
    await getShownFrame(canvasElement, 'two', STORY_B);

    await expect(getLayerFrames(canvasElement)).toHaveLength(2);
    await expect(getSlot(canvasElement, 'three')).toHaveAttribute('data-frame-state', 'pending');
    await expect(getSlot(canvasElement, 'three')).not.toHaveAttribute('data-frame-id');
    await expect(getStats(canvasElement)).toMatchObject({ total: 2, leased: 2, queued: 1 });
    mark(one);

    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Unmount first' }));

    const three = await getShownFrame(canvasElement, 'three', STORY_C);
    await expect(three).toBe(one);
    await expect(getMark(three)).toBe(one.id);
    await expect(readMockPreview(three).args).toEqual({ children: 'Third', size: 'medium' });
    await expect(getLayerFrames(canvasElement)).toHaveLength(2);
    await expect(getStats(canvasElement)).toMatchObject({ total: 2, leased: 2, queued: 0 });
  },
});

/** A story that leaves and comes back while it still renders keeps its frame and its channel. */
export const KeepsItsFrameWhenItReturns = meta.story({
  render: () => <ReturnBench />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scroller = canvas.getByTestId('scroller');
    const slot = getSlot(canvasElement, 'returning');
    const frame = await getShownFrame(canvasElement, 'returning', STORY_SLOW);
    mark(frame);

    scroller.scrollTop = 1500;
    await waitFor(() => expect(slot).toHaveAttribute('data-frame-state', 'pending'));
    scroller.scrollTop = 0;

    const again = await getShownFrame(canvasElement, 'returning', STORY_SLOW);
    await expect(again).toBe(frame);
    await expect(getMark(again)).toBe(frame.id);
    await expect(slot).toHaveAttribute('data-frame-reused', 'false');
    await expect(getLayerFrames(canvasElement)).toHaveLength(1);

    await userEvent.click(canvas.getByRole('button', { name: 'Change label' }));

    await waitFor(() =>
      expect(readMockPreview(frame).args).toEqual({ children: 'Second', size: 'medium' })
    );
    await expect(readMockPreview(frame).mounts).toBe(1);
  },
});

/** A frame that is parked, or is still being brought to its next story, takes no focus. */
export const HiddenFramesTakeNoFocus = meta.story({
  render: () => <SwapBench first={<Story id={STORY_HELD} />} second={<Story id={STORY_B} />} />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const frame = await getShownFrame(canvasElement, 'first', STORY_HELD);
    const expectHidden = async () => {
      await expect(frame).toHaveAttribute('inert');
      await expect(frame).toHaveAttribute('aria-hidden', 'true');
      await expect(frame.tabIndex).toBe(-1);
    };

    await step('a shown frame can be reached', async () => {
      await expect(frame).not.toHaveAttribute('inert');
      await expect(frame).not.toHaveAttribute('aria-hidden');
    });

    await step('a parked frame cannot', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
      await waitFor(() => expect(frame).toHaveAttribute('data-frame-state', 'parked'));
      await expectHidden();
      await waitFor(() => expect(getStats(canvasElement)).toMatchObject({ total: 1, parked: 1 }), {
        timeout: 4000,
      });
    });

    await step('nor can a frame that still shows the story of its last holder', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Mount second' }));
      await waitFor(() => expect(frame).toHaveAttribute('data-frame-state', 'converging'));
      await expectHidden();
      await expect(getComputedStyle(frame).opacity).toBe('0');
    });

    await step('it can be reached again once it shows its story', async () => {
      await waitFor(() => expect(frame).toHaveAttribute('data-frame-state', 'shown'), {
        timeout: 4000,
      });
      await expect(readMockPreview(frame).story).toBe(STORY_B);
      await expect(frame).not.toHaveAttribute('inert');
      await expect(frame).not.toHaveAttribute('aria-hidden');
      await expect(frame.tabIndex).toBe(0);
    });
  },
});

/** The frame covers its slot when something around the surface scales it. */
export const FollowsItsSlotWhenScaled = meta.story({
  render: () => (
    <>
      <ScaledBench name="transformed" style={{ transform: 'scale(0.8)', transformOrigin: '0 0' }} />
      <ScaledBench name="zoomed" style={{ zoom: 0.8 }} />
      <ScaledBench name="enlarged" style={{ zoom: 1.25 }} />
    </>
  ),
  play: async ({ canvasElement }) => {
    for (const name of ['transformed', 'zoomed', 'enlarged']) {
      const frame = await getShownFrame(canvasElement, name, STORY_A);
      const slot = getSlot(canvasElement, name);

      await waitFor(() => {
        const frameRect = frame.getBoundingClientRect();
        const slotRect = slot.getBoundingClientRect();
        expect(slotRect.height).not.toBeCloseTo(100, 0);
        expect(Math.abs(frameRect.left - slotRect.left)).toBeLessThan(1);
        expect(Math.abs(frameRect.top - slotRect.top)).toBeLessThan(1);
        expect(Math.abs(frameRect.width - slotRect.width)).toBeLessThan(1);
        expect(Math.abs(frameRect.height - slotRect.height)).toBeLessThan(1);
      });
    }
  },
});

/** A story of a composed Storybook this manager does not have takes no frame and holds up no one. */
export const UnknownComposedStorybookTakesNoFrame = meta.story({
  render: () => <UnknownRefBench />,
  play: async ({ canvasElement }) => {
    await getShownFrame(canvasElement, 'known', STORY_B);

    await expect(within(canvasElement).getByTestId('unknown-ref-error')).toHaveTextContent(
      'There is no composed Storybook with the id "gone"'
    );
    await expect(getLayerFrames(canvasElement)).toHaveLength(1);
    await expect(getStats(canvasElement)).toMatchObject({ total: 1, leased: 1, queued: 0 });
  },
});

const ClipBench: FC = () => {
  const [isMounted, setIsMounted] = useState(true);

  return (
    <Bench>
      <button type="button" onClick={() => setIsMounted(false)}>
        Unmount
      </button>
      <div
        data-testid="clip"
        style={{ position: 'relative', height: 60, width: 300, overflow: 'hidden' }}
      >
        {isMounted && (
          <Holder name="clipped">
            <Story id={STORY_A} height={200} />
          </Holder>
        )}
        <span data-testid="badge" style={{ position: 'absolute', top: 4, left: 4 }}>
          badge
        </span>
      </div>
      <p data-testid="below" style={{ margin: 0, height: 40, width: 300 }}>
        Below
      </p>
    </Bench>
  );
};

const hitTest = (element: HTMLElement, dx = 20, dy = 20) => {
  const { left, top } = element.getBoundingClientRect();
  return document.elementFromPoint(left + dx, top + dy);
};

/** The frame is a child of the element of its story: the page clips and stacks it as content. */
export const LivesInItsSlot = meta.story({
  parameters: { framePlacement: 'slot' },
  render: () => <ClipBench />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const frame = await getShownFrame(canvasElement, 'clipped', STORY_A);
    const slot = getSlot(canvasElement, 'clipped');
    const originalDocument = frame.contentDocument;

    await step('it fills the element of its story', async () => {
      await expect(frame.parentElement).toBe(slot);
      await expect(slot).not.toHaveAttribute('aria-owns');
      await expect(frame.getBoundingClientRect().height).toBe(200);
      await expect(frame.style.clipPath).toBe('');
    });

    await step('what cuts the story off cuts the frame off', async () => {
      await expect(hitTest(canvas.getByTestId('clip'), 150, 40)).toBe(frame);
      await expect(hitTest(canvas.getByTestId('below'))).toBe(canvas.getByTestId('below'));
    });

    await step('positioned content after it paints above it', async () => {
      await expect(hitTest(canvas.getByTestId('badge'), 5, 5)).toBe(canvas.getByTestId('badge'));
    });

    await step('a spare frame waits at the end of the document', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));

      await waitFor(() => expect(frame).toHaveAttribute('data-frame-state', 'parked'));
      const surfaceId = canvasElement.querySelector<HTMLElement>('[data-preview-frame-surface]')
        ?.dataset.previewFrameSurface;
      await expect(frame.parentElement).toHaveAttribute('data-preview-frame-parking', surfaceId);
      await expect(frame.parentElement?.parentElement).toBe(document.body);
      // This story forces slot placement even when moving a frame reloads it.
      if ('moveBefore' in Element.prototype) {
        await expect(frame.contentDocument).toBe(originalDocument);
      } else {
        await expect(frame.contentDocument).not.toBeNull();
        await expect(frame.contentDocument).not.toBe(originalDocument);
      }
      await expect(frame.getBoundingClientRect().height).toBe(200);
      await expect(document.elementsFromPoint(1, 1)).not.toContain(frame);
    });
  },
});

/** In a layer, the frame is cut off where an element around its story cuts the story off. */
export const IsClippedInALayer = meta.story({
  parameters: { framePlacement: 'layer' },
  render: () => <ClipBench />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const frame = await getShownFrame(canvasElement, 'clipped', STORY_A);
    const slot = getSlot(canvasElement, 'clipped');

    await step('it sits in the layer, over the element of its story', async () => {
      await expect(frame.parentElement).not.toBe(slot);
      await expect(slot).toHaveAttribute('aria-owns', frame.id);
      await waitFor(() => expect(frame.getBoundingClientRect().height).toBe(200));
    });

    await step('what cuts the story off cuts the frame off', async () => {
      await waitFor(() => expect(frame.style.clipPath).toBe('inset(0px 0px 140px)'));
      await expect(hitTest(canvas.getByTestId('clip'), 150, 40)).toBe(frame);
      await expect(hitTest(canvas.getByTestId('below'))).toBe(canvas.getByTestId('below'));
    });

    await step('it paints above positioned content that has no z-index', async () => {
      await expect(hitTest(canvas.getByTestId('badge'), 5, 5)).toBe(frame);
    });
  },
});

export const ReusesAWarmFrameInALayer = ReusesAWarmFrame.extend({
  parameters: { framePlacement: 'layer' },
});

export const QueuesAboveTheCapInALayer = QueuesAboveTheCap.extend({
  parameters: { framePlacement: 'layer' },
});

export const KeepsItsFrameWhenItReturnsInALayer = KeepsItsFrameWhenItReturns.extend({
  parameters: { framePlacement: 'layer' },
});

export const HiddenFramesTakeNoFocusInALayer = HiddenFramesTakeNoFocus.extend({
  parameters: { framePlacement: 'layer' },
});

/** A spare frame runs no story: it is told to unselect the one it showed. */
export const SpareFrameRunsNoStory = meta.story({
  render: () => <SwapBench first={<Story id={STORY_A} />} second={<Story id={STORY_A} />} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await getShownFrame(canvasElement, 'first', STORY_A);

    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
    await waitFor(() => expect(first).toHaveAttribute('data-frame-state', 'parked'));
    await waitFor(() => expect(readMockPreview(first).story).toBe(''));

    await userEvent.click(canvas.getByRole('button', { name: 'Mount second' }));
    const second = await getShownFrame(canvasElement, 'second', STORY_A);
    await expect(second).toBe(first);
    await expect(readMockPreview(second).mounts).toBe(2);
  },
});

const getPlayed = (canvasElement: HTMLElement, name: string, storyId: string) =>
  waitFor(
    async () => {
      const frame = await getShownFrame(canvasElement, name, storyId);
      const { playStarted, playEnded } = readMockPreview(frame);
      expect(playEnded).toBeGreaterThan(0);
      return { playStarted: playStarted as number, playEnded: playEnded as number };
    },
    { timeout: 4000 }
  );

/** Stories with a play function play one after the other, and each is shown while it waits. */
export const PlaysOneAtATime = meta.story({
  render: () => (
    <Bench>
      <Holder name="one">
        <Story id={STORY_PLAYS} height={60} />
      </Holder>
      <Holder name="two">
        <Story id={STORY_PLAYS_TOO} height={60} />
      </Holder>
    </Bench>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(getSlot(canvasElement, 'one')).toHaveAttribute('data-frame-state', 'shown');
      expect(getSlot(canvasElement, 'two')).toHaveAttribute('data-frame-state', 'shown');
    });

    const [first, second] = (
      await Promise.all([
        getPlayed(canvasElement, 'one', STORY_PLAYS),
        getPlayed(canvasElement, 'two', STORY_PLAYS_TOO),
      ])
    ).sort((a, b) => a.playStarted - b.playStarted);

    await expect(first.playEnded - first.playStarted).toBeGreaterThanOrEqual(PLAY_MS[STORY_PLAYS]);
    await expect(second.playStarted).toBeGreaterThanOrEqual(first.playEnded);
  },
});

const PriorityBench: FC = () => {
  const [shown, setShown] = useState<'holder' | 'all' | 'waiting'>('holder');

  return (
    <>
      <button type="button" onClick={() => setShown('all')}>
        Mount two more
      </button>
      <button type="button" onClick={() => setShown('waiting')}>
        Unmount holder
      </button>
      <div data-testid="scroller" style={{ height: 240, overflow: 'auto' }}>
        <Bench maxFrames={1}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {shown !== 'waiting' && (
              <Holder name="holder">
                <Story id={STORY_A} height={60} />
              </Holder>
            )}
            {shown !== 'holder' && (
              <div style={{ order: 2 }}>
                <Holder name="below">
                  <Story id={STORY_B} height={60} />
                </Holder>
              </div>
            )}
            {shown !== 'holder' && (
              <Holder name="visible">
                <Story id={STORY_C} height={60} />
              </Holder>
            )}
            <div style={{ order: 1, height: 300 }}>Between</div>
          </div>
        </Bench>
      </div>
    </>
  );
};

/** A story on screen gets a frame before one that asked earlier and is not on screen. */
export const VisibleStoriesGoFirst = meta.story({
  render: () => <PriorityBench />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await getShownFrame(canvasElement, 'holder', STORY_A);

    await step(
      'the story below the fold asks first, the story on screen is served first',
      async () => {
        await userEvent.click(canvas.getByRole('button', { name: 'Mount two more' }));
        await waitFor(() => expect(getStats(canvasElement)).toMatchObject({ queued: 2 }));
        await userEvent.click(canvas.getByRole('button', { name: 'Unmount holder' }));

        await getShownFrame(canvasElement, 'visible', STORY_C);
        await expect(getSlot(canvasElement, 'below')).toHaveAttribute(
          'data-frame-state',
          'pending'
        );
        await expect(getStats(canvasElement)).toMatchObject({ total: 1, leased: 1, queued: 1 });
      }
    );

    await step('scrolled to, the other story takes the frame over', async () => {
      canvas.getByTestId('scroller').scrollTop = 400;

      await getShownFrame(canvasElement, 'below', STORY_B);
      await waitFor(() =>
        expect(getSlot(canvasElement, 'visible')).toHaveAttribute('data-frame-state', 'pending')
      );
      await expect(getLayerFrames(canvasElement)).toHaveLength(1);
    });
  },
});

const OldRefBench: FC = () => {
  const [refId] = useState(() => `${OLD_REF_PREFIX}${(oldRefCount += 1)}`);

  return (
    <SwapBench
      first={<Story id={STORY_A} refId={refId} />}
      second={<Story id={STORY_C} refId={refId} args={{ children: 'Second' }} />}
    />
  );
};

/** A story of a composed Storybook takes the warm frame of another story of that Storybook. */
export const ReusesAWarmFrameOfAComposedStorybook = meta.story({
  render: () => (
    <SwapBench
      first={<Story id={STORY_A} refId={REF_ID} args={{ children: 'First' }} />}
      second={<Story id={STORY_C} refId={REF_ID} />}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await getShownFrame(canvasElement, 'first', STORY_A);
    await expect(getPreviewFrame(first.id)).toMatchObject({ kind: 'instance', refId: REF_ID });
    await expect(first.getAttribute('src')).toContain(`&refId=${REF_ID}`);
    mark(first);

    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
    await waitFor(() => expect(first).toHaveAttribute('data-frame-state', 'parked'));
    await waitFor(() => expect(getStats(canvasElement)).toMatchObject({ parked: 1 }));
    await userEvent.click(canvas.getByRole('button', { name: 'Mount second' }));

    const second = await getShownFrame(canvasElement, 'second', STORY_C);
    await expect(second).toBe(first);
    await expect(getMark(second)).toBe(first.id);
    await expect(getSlot(canvasElement, 'second')).toHaveAttribute('data-frame-reused', 'true');
    await expect(readMockPreview(second)).toMatchObject({
      args: { children: 'Button', size: 'medium' },
      globals: { theme: 'light', locale: 'en' },
    });
    await expect(getLayerFrames(canvasElement)).toHaveLength(1);
  },
});

/** A preview that leaves a step unanswered is not re-used: the story gets a new frame. */
export const OldComposedStorybookGetsANewFrame = meta.story({
  render: () => <OldRefBench />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await getShownFrame(canvasElement, 'first', STORY_A);

    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
    await waitFor(() => expect(first).toHaveAttribute('data-frame-state', 'parked'));
    await waitFor(() => expect(getStats(canvasElement)).toMatchObject({ parked: 1 }));
    await userEvent.click(canvas.getByRole('button', { name: 'Mount second' }));

    const slot = getSlot(canvasElement, 'second');
    await waitFor(() => expect(slot).toHaveAttribute('data-frame-id', first.id));
    await expect(slot).toHaveAttribute('data-frame-reused', 'true');
    await waitFor(() => expect(slot).toHaveAttribute('data-frame-reused', 'false'), {
      timeout: 6000,
    });
    const second = await getShownFrame(canvasElement, 'second', STORY_C);
    await expect(second).not.toBe(first);
    await waitFor(() => expect(first.isConnected).toBe(false));
    await expect(readMockPreview(second).args).toEqual({ children: 'Second', size: 'medium' });
    await expect(second.getAttribute('src')).toContain(`#id=${STORY_C}&args=children:Second`);
    await waitFor(() => expect(getStats(canvasElement)).toMatchObject({ total: 1, leased: 1 }));
  },
});

/** A frame whose story plays is not kept hidden: a play function takes the focus of the page. */
export const RemovesAFrameThatPlaysWhenItIsLeft = meta.story({
  render: () => (
    <SwapBench first={<Story id={STORY_PLAYS_LONG} />} second={<Story id={STORY_B} />} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const frame = await getShownFrame(canvasElement, 'first', STORY_PLAYS_LONG);
    await waitFor(() => expect(readMockPreview(frame).playStarted).toBeGreaterThan(0));
    await expect(readMockPreview(frame).playEnded).toBeUndefined();

    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));

    await waitFor(() => expect(frame.isConnected).toBe(false), { timeout: 1000 });
    await expect(getPreviewFrame(frame.id)).toBeUndefined();
    await expect(getStats(canvasElement)).toMatchObject({ total: 0, parked: 0 });
  },
});

const ToggledControlBench: FC = () => {
  const [hasControl, setHasControl] = useState(false);

  return (
    <Bench>
      <button type="button" onClick={() => setHasControl((value) => !value)}>
        Toggle control
      </button>
      <Holder name="toggled">
        <Story id={STORY_A} height={120} experimental_openInCanvas={hasControl} />
      </Holder>
    </Bench>
  );
};

/** A story keeps its slot, its frame and the document in it when its control comes or goes. */
export const KeepsItsFrameWhenItsControlComesOrGoes = meta.story({
  render: () => <ToggledControlBench />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const holder = canvas.getByTestId('holder-toggled');
    const slot = getSlot(canvasElement, 'toggled');
    const frame = await getShownFrame(canvasElement, 'toggled', STORY_A);
    mark(frame);
    const expectSame = async () => {
      await expect(getSlot(canvasElement, 'toggled')).toBe(slot);
      await expect(await getShownFrame(canvasElement, 'toggled', STORY_A)).toBe(frame);
      await expect(getMark(frame)).toBe(frame.id);
      await expect(readMockPreview(frame).mounts).toBe(1);
      await expect(getStats(canvasElement)).toMatchObject({ total: 1, leased: 1 });
    };

    await step('the control comes', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Toggle control' }));

      await expect(
        within(holder).getByRole('button', { name: 'Open in canvas' })
      ).toBeInTheDocument();
      await expectSame();
    });

    await step('and goes', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Toggle control' }));

      await expect(within(holder).queryByRole('button')).not.toBeInTheDocument();
      await expectSame();
    });
  },
});

const knownStories = { current: true };
const selectStory = fn().mockName('api::selectStory');

// A manager that shows a page without a canvas, and that knows the story or not.
const pageContext: any = {
  state: {},
  api: {
    ...managerContext.api,
    getUserGlobals: () => ({}),
    getData: (id: string) =>
      knownStories.current ? { type: 'story', id, initialArgs: { children: 'Button' } } : undefined,
    getCurrentStoryData: () => undefined,
    getUrlState: () => ({ viewMode: 'settings' }),
    getChannel: () => undefined,
    setQueryParams: fn().mockName('api::setQueryParams'),
    selectStory,
  },
};

/** A story gives its frame to the canvas only when the canvas is going to show the story. */
export const GivesItsFrameForAKnownStoryOnly = meta.story({
  decorators: [
    (StoryFn) => (
      <ManagerContext.Provider value={pageContext}>
        <StoryFn />
      </ManagerContext.Provider>
    ),
  ],
  beforeEach: () => {
    knownStories.current = false;
    clearSpareCanvasFrames();
    return () => {
      knownStories.current = true;
      clearSpareCanvasFrames();
    };
  },
  render: () => (
    <Bench>
      <Holder name="given">
        <Story id={STORY_A} height={120} experimental_openInCanvas />
      </Holder>
    </Bench>
  ),
  play: async ({ canvasElement, step }) => {
    const holder = within(canvasElement).getByTestId('holder-given');
    const open = () => within(holder).getByRole('button', { name: 'Open in canvas' });
    const frame = await getShownFrame(canvasElement, 'given', STORY_A);

    await step('it keeps its frame when the manager does not know the story', async () => {
      await userEvent.click(open());

      await expect(listSpareCanvasFrames()).toEqual([]);
      await expect(await getShownFrame(canvasElement, 'given', STORY_A)).toBe(frame);
      await expect(getPreviewFrame(frame.id)?.element).toBe(frame);
      await expect(selectStory).not.toHaveBeenCalled();
    });

    await step('opens a known story in the canvas', async () => {
      knownStories.current = true;
      await userEvent.click(open());

      if ('moveBefore' in Element.prototype) {
        await expect(listSpareCanvasFrames()).toMatchObject([{ id: frame.id, storyId: STORY_A }]);
      } else {
        await expect(listSpareCanvasFrames()).toEqual([]);
        await expect(await getShownFrame(canvasElement, 'given', STORY_A)).toBe(frame);
      }
      await expect(selectStory).toHaveBeenCalledWith(STORY_A, undefined, { ref: undefined });
    });
  },
});
