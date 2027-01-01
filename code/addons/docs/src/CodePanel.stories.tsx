import React, { useState, type ComponentProps } from 'react';

import { Channel, type ChannelEvent } from 'storybook/internal/channels';
import { STORY_PREPARED } from 'storybook/internal/core-events';
import { SNIPPET_RENDERED } from 'storybook/internal/docs-tools';
import { ManagerContext } from 'storybook/manager-api';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, userEvent, waitFor, within } from 'storybook/test';

import type { SourceParameters } from './blocks/blocks/Source.tsx';
import { CodePanel, captureSnippets } from './CodePanel.tsx';

const createChannel = () => {
  const channel = new Channel({});
  const channelCache = captureSnippets(channel);
  const managerContext = {
    state: {},
    api: { on: channel.on.bind(channel), off: channel.off.bind(channel) },
  } as unknown as ComponentProps<typeof ManagerContext.Provider>['value'];
  const receiveFromRef = (type: string, payload: { id: string; source?: string }) =>
    channel.receive({ type, from: 'ref', args: [payload], refId: 'composed' } as ChannelEvent);

  return { channel, channelCache, managerContext, receiveFromRef };
};

const CodePanelFixture = () => {
  const [{ channel, channelCache, managerContext, receiveFromRef }] = useState(createChannel);
  const [storyId, setStoryId] = useState('example--first');
  const [refId, setRefId] = useState<string>();
  const [sources, setSources] = useState<Record<string, SourceParameters>>({
    'example--first': { originalSource: 'original first story' },
    'example--second': { originalSource: 'original second story' },
  });
  const prepare = (source: SourceParameters, id = storyId) => {
    setSources((current) => ({ ...current, [id]: { ...current[id], ...source } }));
    channel.emit(STORY_PREPARED, { id });
  };

  const emit = (text: string, language?: 'html' | 'json' | 'css', id = storyId) =>
    channel.emit(SNIPPET_RENDERED, { id, source: text, language });

  return (
    <ManagerContext.Provider value={managerContext}>
      <button onClick={() => emit('<p>HTML snippet</p>', 'html')}>Emit HTML</button>
      <button onClick={() => emit('{"message":"JSON snippet"}', 'json')}>Emit JSON</button>
      <button onClick={() => emit('no language')}>Emit without language</button>
      <button onClick={() => prepare({ language: 'json' })}>Set language override</button>
      <button onClick={() => prepare({ language: undefined })}>Remove language override</button>
      <button onClick={() => prepare({ code: 'code override' })}>Set code override</button>
      <button
        onClick={() => {
          setStoryId('example--second');
          prepare({}, 'example--second');
        }}
      >
        Next story
      </button>
      <button onClick={() => setStoryId('example--first')}>Return to previous story</button>
      <button
        onClick={() => {
          prepare({}, 'example--second');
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
      <button
        onClick={() =>
          receiveFromRef(SNIPPET_RENDERED, { id: storyId, source: 'composed snippet' })
        }
      >
        Emit same story of the ref
      </button>
      <button onClick={() => receiveFromRef(STORY_PREPARED, { id: storyId })}>
        Prepare same story of the ref
      </button>
      <button onClick={() => setRefId('composed')}>Select same story of the ref</button>
      <CodePanel
        active
        currentStoryId={storyId}
        currentRefId={refId}
        channelCache={channelCache}
        storyParameters={{ docs: { source: sources[storyId] } }}
        storyPrepared
      />
    </ManagerContext.Provider>
  );
};

const EarlyEmitFixture = ({
  initialRefId,
  localSnippet,
  composedSnippet,
}: {
  initialRefId?: string;
  localSnippet?: string;
  composedSnippet?: string;
}) => {
  const [{ channelCache, managerContext }] = useState(() => {
    const { channel, receiveFromRef, ...rest } = createChannel();
    if (localSnippet) {
      channel.emit(SNIPPET_RENDERED, { id: 'example--first', source: localSnippet });
    }
    if (composedSnippet) {
      receiveFromRef(SNIPPET_RENDERED, { id: 'example--first', source: composedSnippet });
    }
    return rest;
  });
  const [refId, setRefId] = useState(initialRefId);

  return (
    <ManagerContext.Provider value={managerContext}>
      <button onClick={() => setRefId('composed')}>Select composed</button>
      <button onClick={() => setRefId(undefined)}>Select local</button>
      <CodePanel
        active
        currentStoryId="example--first"
        currentRefId={refId}
        channelCache={channelCache}
        storyParameters={{ docs: { source: { originalSource: 'original source' } } }}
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
    await userEvent.click(canvas.getByRole('button', { name: 'Emit HTML' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent('code override')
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

export const ShowsOriginalSourceAgainWhenReturningToStory: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Next story' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent(
        'original second story'
      )
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Return to previous story' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-jsx')).toHaveTextContent('original first story')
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
    await waitFor(() =>
      expect(canvasElement.querySelector('.language-html')).toHaveTextContent('HTML snippet')
    );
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
  render: () => <EarlyEmitFixture localSnippet="local snippet" />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent('local snippet'));
  },
};

export const DoesNotSeedComposedSnippetIntoLocalPanel: Story = {
  render: () => <EarlyEmitFixture composedSnippet="composed snippet" />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent('original source'));
  },
};

export const DoesNotSeedLocalSnippetIntoComposedPanel: Story = {
  render: () => <EarlyEmitFixture initialRefId="composed" localSnippet="local snippet" />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent('original source'));
  },
};

export const SeedsComposedSnippetBeforeMount: Story = {
  render: () => <EarlyEmitFixture initialRefId="composed" composedSnippet="composed snippet" />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent('composed snippet'));
  },
};

export const NavigatesBetweenPreMountSnippets: Story = {
  render: () => (
    <EarlyEmitFixture localSnippet="local snippet" composedSnippet="composed snippet" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement).toHaveTextContent('local snippet'));
    await userEvent.click(canvas.getByRole('button', { name: 'Select composed' }));
    await waitFor(() => expect(canvasElement).toHaveTextContent('composed snippet'));
    await userEvent.click(canvas.getByRole('button', { name: 'Select local' }));
    await waitFor(() => expect(canvasElement).toHaveTextContent('local snippet'));
  },
};
