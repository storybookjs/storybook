import React, { useRef, useState, type ComponentProps } from 'react';

import { Channel, type ChannelEvent, type ChannelHandler } from 'storybook/internal/channels';
import { STORY_PREPARED } from 'storybook/internal/core-events';
import { SNIPPET_RENDERED } from 'storybook/internal/docs-tools';
import { ManagerContext } from 'storybook/manager-api';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, userEvent, waitFor, within } from 'storybook/test';

import type { SourceParameters } from './blocks/blocks/Source.tsx';
import { CodePanel, captureSnippets } from './CodePanel.tsx';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Minimal manager context wired to `channel`.
 * getCurrentParameter delegates to `getSourceParam` so each story can override it per-render.
 */
function makeManagerContext(
  channel: Channel,
  getSourceParam: () => SourceParameters
): ComponentProps<typeof ManagerContext.Provider>['value'] {
  return {
    state: {},
    api: {
      on: channel.on.bind(channel),
      off: channel.off.bind(channel),
      emit: channel.emit.bind(channel),
      getCurrentParameter: () => ({ source: getSourceParam() }),
    },
  } as unknown as ComponentProps<typeof ManagerContext.Provider>['value'];
}

/**
 * Creates a channel + ref-aware cache and registers the early SNIPPET_RENDERED listener.
 * Returns `{ channel, channelCache, emitFromRef }`.
 *
 * - `channel.emit(SNIPPET_RENDERED, { id, source, ... })` simulates a local event.
 * - `emitFromRef(refId, storyId, source)` simulates a ref event arriving via transport.
 *
 * Call this inside `useState(() => { ... })` or similar synchronous context so the listener
 * is registered (and optional pre-mount emissions happen) before CodePanel first renders.
 */
function createEarlyChannel() {
  let transportHandler: ChannelHandler = () => {};
  const ch = new Channel({
    transport: {
      setHandler: (h) => {
        transportHandler = h;
      },
      send: () => {},
    },
  });

  const cache = captureSnippets(ch);

  const emitFromRef = (refId: string, storyId: string, source: string) =>
    transportHandler({
      type: SNIPPET_RENDERED,
      from: 'ref',
      args: [{ id: storyId, source }],
      refId,
    } as ChannelEvent & { refId: string });

  return { channel: ch, channelCache: cache, emitFromRef };
}

// ---------------------------------------------------------------------------
// Main interactive fixture
// ---------------------------------------------------------------------------

const CodePanelFixture = () => {
  const receiveFromTransport = useRef<ChannelHandler>(() => {});
  const [channel] = useState(
    () =>
      new Channel({
        transport: {
          setHandler: (handler) => {
            receiveFromTransport.current = handler;
          },
          send: () => {},
        },
      })
  );
  const [storyId, setStoryId] = useState('example--first');
  const [refId, setRefId] = useState<string>();
  const source = useRef<SourceParameters>({ originalSource: 'original first story' });
  const [managerContext] = useState(() => makeManagerContext(channel, () => source.current));
  const updateSource = (nextSource: SourceParameters) => {
    source.current = nextSource;
    channel.emit(STORY_PREPARED, { id: storyId });
  };

  const emit = (text: string, language?: 'html' | 'json' | 'css', id = storyId) =>
    channel.emit(SNIPPET_RENDERED, { id, source: text, language });

  const emitFromRef = (text: string) =>
    receiveFromTransport.current({
      type: SNIPPET_RENDERED,
      from: 'ref',
      args: [{ id: storyId, source: text, language: 'css' }],
      refId: 'composed',
    } as Parameters<ChannelHandler>[0]);

  return (
    <ManagerContext.Provider value={managerContext}>
      <button onClick={() => emit('<p>HTML snippet</p>', 'html')}>Emit HTML</button>
      <button onClick={() => emit('{"message":"JSON snippet"}', 'json')}>Emit JSON</button>
      <button onClick={() => emit('no language')}>Emit without language</button>
      <button onClick={() => updateSource({ ...source.current, language: 'json' })}>
        Set language override
      </button>
      <button onClick={() => updateSource({ ...source.current, language: undefined })}>
        Remove language override
      </button>
      <button onClick={() => updateSource({ ...source.current, code: '<p>HTML snippet</p>' })}>
        Set code override
      </button>
      <button
        onClick={() => {
          setStoryId('example--second');
          updateSource({ originalSource: 'original second story' });
        }}
      >
        Next story
      </button>
      <button
        onClick={() => {
          setStoryId('example--first');
          updateSource({ originalSource: 'original first story' });
        }}
      >
        Previous story
      </button>
      <button onClick={() => emit('<p>second story snippet</p>', 'html', 'example--second')}>
        Emit next story snippet
      </button>
      <button onClick={() => emit('stale snippet', 'css', 'example--first')}>
        Emit previous story
      </button>
      <button onClick={() => emitFromRef('composed snippet')}>Emit same story of the ref</button>
      <button onClick={() => setRefId('composed')}>Select same story of the ref</button>
      <CodePanel
        active
        currentStoryId={storyId}
        currentRefId={refId}
        storyParameters={undefined}
        storyPrepared
      />
    </ManagerContext.Provider>
  );
};

// ---------------------------------------------------------------------------
// Remount fixture — tests that a composed snippet survives unmount/remount
// ---------------------------------------------------------------------------

/**
 * Fixture for remount tests.
 * An early listener is registered synchronously (in the useState lazy init for the channel) so
 * composed-ref snippets are captured with their refId before CodePanel ever mounts.
 * The channelCache is then passed to CodePanel, which reads from it on each mount.
 */
const RemountSeedFixture = () => {
  const [{ channel, channelCache, emitFromRef: emitRefEvent }] = useState(() =>
    createEarlyChannel()
  );

  const [managerContext] = useState(() => makeManagerContext(channel, () => ({})));
  const [mounted, setMounted] = useState(true);
  const [refId, setRefId] = useState<string | undefined>(undefined);

  const emitFromRef = () => emitRefEvent('composed', 'remount-test--story', 'composed snippet');

  return (
    <ManagerContext.Provider value={managerContext}>
      <button onClick={emitFromRef}>Emit from ref</button>
      <button
        onClick={() => {
          setMounted(false);
          setRefId('composed');
        }}
      >
        Unmount and switch to composed
      </button>
      <button onClick={() => setMounted(true)}>Remount</button>
      {mounted && (
        <CodePanel
          active
          currentStoryId="remount-test--story"
          currentRefId={refId}
          channelCache={channelCache}
          storyParameters={undefined}
          storyPrepared
        />
      )}
    </ManagerContext.Provider>
  );
};

// ---------------------------------------------------------------------------
// Early-emit fixture — exercises pre-mount seeding via real Channel events
//
// By emitting inside the useState lazy initialiser (which runs synchronously before any child
// renders), the cache is populated before CodePanel's own useState initialiser reads from it.
// This is the equivalent of manager.tsx registering the listener before the panel first opens.
// ---------------------------------------------------------------------------

/**
 * Renders a CodePanel that was pre-seeded before mount via a real SNIPPET_RENDERED event.
 * `emitBeforeMount` is called synchronously (inside useState init), before any React child renders.
 */
const EarlyEmitFixture = ({
  storyId,
  currentRefId,
  emitBeforeMount,
}: {
  storyId: string;
  currentRefId?: string;
  emitBeforeMount: (
    emit: (localSource: string) => void,
    emitFromRef: (refId: string, source: string) => void
  ) => void;
}) => {
  const [{ channel, channelCache }] = useState(() => {
    const earlyChannel = createEarlyChannel();
    // Emit synchronously before CodePanel (a child) renders.
    emitBeforeMount(
      (src) => earlyChannel.channel.emit(SNIPPET_RENDERED, { id: storyId, source: src }),
      (refId, src) => earlyChannel.emitFromRef(refId, storyId, src)
    );
    return earlyChannel;
  });

  const [managerContext] = useState(() => makeManagerContext(channel, () => ({})));
  const [refId, setRefId] = useState(currentRefId);

  return (
    <ManagerContext.Provider value={managerContext}>
      <button onClick={() => setRefId('composed')}>Select composed</button>
      <button onClick={() => setRefId(undefined)}>Select local</button>
      <CodePanel
        active
        currentStoryId={storyId}
        currentRefId={refId}
        channelCache={channelCache}
        storyParameters={undefined}
        storyPrepared
      />
    </ManagerContext.Provider>
  );
};

/**
 * Channel-isolation fixture.
 * Channel A receives a snippet. CodePanel is wired to channel B's (empty) cache.
 * Verifies that a different channel instance does not contaminate an unrelated panel.
 */
const ChannelIsolationFixture = () => {
  const [{ channelCache: cacheB, channel: channelB }] = useState(() => {
    // Channel A: gets a snippet
    const { channel: chA, emitFromRef } = createEarlyChannel();
    chA.emit(SNIPPET_RENDERED, { id: 'isolation-test--story', source: 'channel A snippet' });
    emitFromRef('some-ref', 'isolation-test--story', 'channel A ref snippet');

    // Channel B: empty — CodePanel is wired to this one
    const channelSetup = createEarlyChannel();
    return channelSetup;
  });

  const [managerContext] = useState(() => makeManagerContext(channelB, () => ({})));

  return (
    <ManagerContext.Provider value={managerContext}>
      <CodePanel
        active
        currentStoryId="isolation-test--story"
        channelCache={cacheB}
        storyParameters={undefined}
        storyPrepared
      />
    </ManagerContext.Provider>
  );
};

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

const meta = {
  component: CodePanelFixture,
  tags: ['vitest'],
  parameters: { chromatic: { disableSnapshot: true } },
} satisfies Meta<typeof CodePanelFixture>;
export default meta;
type Story = StoryObj<typeof meta>;

// ---------------------------------------------------------------------------
// Interactive / navigation stories  (unchanged logic, no channelCache needed)
// ---------------------------------------------------------------------------

export const LanguageEventsAndOverrides: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Emit JSON' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-json')).toHaveTextContent('JSON snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Emit without language' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent('no language')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Set language override' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-json')).toHaveTextContent('HTML snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Remove language override' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Set code override' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent('HTML snippet')
    );
  },
};

export const StoryNavigation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Next story' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent(
        'original second story'
      )
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Emit previous story' }));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent('original second story');
    expect(canvasElement.querySelector('.language-css')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Emit JSON' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-json')).toHaveTextContent('JSON snippet')
    );
  },
};

export const ShowsSnippetEmittedBeforeNavigation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit next story snippet' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Next story' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent(
        'second story snippet'
      )
    );
  },
};

export const KeepsSnippetWhenPreviousStoryEmitsLate: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Next story' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Emit previous story' }));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet');
  },
};

export const ShowsSnippetAgainWhenReturningToStory: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Next story' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent(
        'original second story'
      )
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Previous story' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
  },
};

export const KeepsSnippetsOfSameStoryIdApartByRef: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Emit same story of the ref' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Select same story of the ref' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-css')).toHaveTextContent('composed snippet')
    );
  },
};

// ---------------------------------------------------------------------------
// Pre-mount seeding stories  (real Channel events, not raw prop injection)
// ---------------------------------------------------------------------------

// Positive control: a local snippet emitted before CodePanel mounts must seed a local panel.
export const SeedsLocalSnippetBeforeMount: Story = {
  render: () => (
    <EarlyEmitFixture
      storyId="seed-test--story"
      emitBeforeMount={(emitLocal) => emitLocal('local snippet')}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent('local snippet'));
  },
};

// Regression: a composed-ref snippet must NOT seed a local panel (same bare story id).
export const DoesNotSeedComposedSnippetIntoLocalPanel: Story = {
  render: () => (
    <EarlyEmitFixture
      storyId="seed-test--story"
      currentRefId={undefined}
      emitBeforeMount={(_emitLocal, emitFromRef) => emitFromRef('composed', 'composed snippet')}
    />
  ),
  play: async ({ canvasElement }) => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(canvasElement).not.toHaveTextContent('composed snippet');
  },
};

// Regression: a local snippet must NOT seed a composed panel (same bare story id).
export const DoesNotSeedLocalSnippetIntoComposedPanel: Story = {
  render: () => (
    <EarlyEmitFixture
      storyId="seed-test--story"
      currentRefId="composed"
      emitBeforeMount={(emitLocal) => emitLocal('local snippet')}
    />
  ),
  play: async ({ canvasElement }) => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(canvasElement).not.toHaveTextContent('local snippet');
  },
};

// Positive control: a composed snippet emitted before mount must seed the matching composed panel.
export const SeedsComposedSnippetBeforeMount: Story = {
  render: () => (
    <EarlyEmitFixture
      storyId="seed-test--story"
      currentRefId="composed"
      emitBeforeMount={(_emitLocal, emitFromRef) => emitFromRef('composed', 'composed snippet')}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent('composed snippet'));
  },
};

// ---------------------------------------------------------------------------
// Remount seeding story — channelCache survives CodePanel unmount/remount
// ---------------------------------------------------------------------------

// After emitting a composed snippet (while CodePanel is mounted, so the cache is populated),
// unmounting CodePanel destroys its React state.  Remounting must restore the snippet from the
// channelCache that was kept alive by the fixture's early listener.
export const NavigatesBetweenPreMountSnippets: Story = {
  render: () => (
    <EarlyEmitFixture
      storyId="seed-test--story"
      emitBeforeMount={(emitLocal, emitFromRef) => {
        emitLocal('local initial snippet');
        emitFromRef('composed', 'composed initial snippet');
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement).toHaveTextContent('local initial snippet'));
    await userEvent.click(canvas.getByRole('button', { name: 'Select composed' }));
    await waitFor(() => expect(canvasElement).toHaveTextContent('composed initial snippet'));
    await userEvent.click(canvas.getByRole('button', { name: 'Select local' }));
    await waitFor(() => expect(canvasElement).toHaveTextContent('local initial snippet'));
  },
};

export const SeedsComposedSnippetOnRemount: Story = {
  render: () => <RemountSeedFixture />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit from ref' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Unmount and switch to composed' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Remount' }));
    await waitFor(() => expect(canvasElement).toHaveTextContent('composed snippet'));
  },
};

// ---------------------------------------------------------------------------
// Channel-isolation story — events on one channel must not bleed into another
// ---------------------------------------------------------------------------

// Two completely independent Channel instances with their own caches.
// Channel A is loaded with snippets. CodePanel is wired to Channel B's (empty) cache.
// No snippet from Channel A must appear.
export const DoesNotCrossChannels: Story = {
  render: () => <ChannelIsolationFixture />,
  play: async ({ canvasElement }) => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(canvasElement).not.toHaveTextContent('channel A snippet');
    expect(canvasElement).not.toHaveTextContent('channel A ref snippet');
  },
};
