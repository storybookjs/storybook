import React, { useRef, useState, type ComponentProps } from 'react';

import { Channel, type ChannelEvent, type ChannelHandler } from 'storybook/internal/channels';
import { STORY_PREPARED } from 'storybook/internal/core-events';
import { SNIPPET_RENDERED } from 'storybook/internal/docs-tools';
import { ManagerContext } from 'storybook/manager-api';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, userEvent, waitFor, within } from 'storybook/test';

import type { SourceParameters } from './blocks/blocks/Source.tsx';
import { CodePanel, captureSnippets } from './CodePanel.tsx';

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

  const receiveFromRef = (type: string, refId: string, payload: { id: string; source?: string }) =>
    transportHandler({ type, from: 'ref', args: [payload], refId } as ChannelEvent & {
      refId: string;
    });
  const emitFromRef = (refId: string, storyId: string, source: string) =>
    receiveFromRef(SNIPPET_RENDERED, refId, { id: storyId, source });
  const prepareFromRef = (refId: string, storyId: string) =>
    receiveFromRef(STORY_PREPARED, refId, { id: storyId });

  return { channel: ch, channelCache: cache, emitFromRef, prepareFromRef };
}

const CodePanelFixture = () => {
  const [{ channel, channelCache, emitFromRef, prepareFromRef }] = useState(createEarlyChannel);
  const [storyId, setStoryId] = useState('example--first');
  const [refId, setRefId] = useState<string>();
  const source = useRef<SourceParameters>({ originalSource: 'original first story' });
  const [managerContext] = useState(() => makeManagerContext(channel, () => source.current));
  const prepare = (nextSource: SourceParameters, id = storyId) => {
    source.current = nextSource;
    channel.emit(STORY_PREPARED, { id });
  };

  const emit = (text: string, language?: 'html' | 'json' | 'css', id = storyId) =>
    channel.emit(SNIPPET_RENDERED, { id, source: text, language });

  return (
    <ManagerContext.Provider value={managerContext}>
      <button onClick={() => emit('<p>HTML snippet</p>', 'html')}>Emit HTML</button>
      <button onClick={() => emit('{"message":"JSON snippet"}', 'json')}>Emit JSON</button>
      <button onClick={() => emit('no language')}>Emit without language</button>
      <button onClick={() => prepare({ ...source.current, language: 'json' })}>
        Set language override
      </button>
      <button onClick={() => prepare({ ...source.current, language: undefined })}>
        Remove language override
      </button>
      <button onClick={() => prepare({ ...source.current, code: '<p>HTML snippet</p>' })}>
        Set code override
      </button>
      <button
        onClick={() => {
          setStoryId('example--second');
          prepare({ originalSource: 'original second story' }, 'example--second');
        }}
      >
        Next story
      </button>
      <button onClick={() => setStoryId('example--first')}>Return to previous story</button>
      <button
        onClick={() => {
          prepare({ originalSource: 'original second story' }, 'example--second');
          emit('<p>second story snippet</p>', 'html', 'example--second');
        }}
      >
        Render next story
      </button>
      <button onClick={() => setStoryId('example--second')}>Select next story</button>
      <button onClick={() => prepare({ originalSource: 'custom render source' })}>
        Edit to custom render
      </button>
      <button onClick={() => emit('stale snippet', 'css', 'example--first')}>
        Emit previous story
      </button>
      <button onClick={() => emitFromRef('composed', storyId, 'composed snippet')}>
        Emit same story of the ref
      </button>
      <button onClick={() => prepareFromRef('composed', storyId)}>
        Prepare same story of the ref
      </button>
      <button onClick={() => setRefId('composed')}>Select same story of the ref</button>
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

const ChannelIsolationFixture = () => {
  const [{ channelCache: cacheB, channel: channelB }] = useState(() => {
    const { channel: chA, emitFromRef } = createEarlyChannel();
    chA.emit(SNIPPET_RENDERED, { id: 'isolation-test--story', source: 'channel A snippet' });
    emitFromRef('some-ref', 'isolation-test--story', 'channel A ref snippet');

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

const meta = {
  component: CodePanelFixture,
  tags: ['vitest'],
  parameters: { chromatic: { disableSnapshot: true } },
} satisfies Meta<typeof CodePanelFixture>;
export default meta;
type Story = StoryObj<typeof meta>;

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
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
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
    await userEvent.click(canvas.getByRole('button', { name: 'Render next story' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Select next story' }));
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
    await userEvent.click(canvas.getByRole('button', { name: 'Return to previous story' }));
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
    await waitFor(() => expect(canvasElement).toHaveTextContent('composed snippet'));
  },
};

export const ShowsOriginalSourceAfterEditingToCustomRender: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Edit to custom render' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent('custom render source')
    );
  },
};

export const KeepsLocalSnippetWhenSameStoryOfRefIsPrepared: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Emit same story of the ref' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Prepare same story of the ref' }));
    expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet');
    await userEvent.click(canvas.getByRole('button', { name: 'Select same story of the ref' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent('original first story')
    );
  },
};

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
