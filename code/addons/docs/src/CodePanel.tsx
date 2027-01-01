import React, { useCallback, useSyncExternalStore } from 'react';

import type { Channel } from 'storybook/internal/channels';
import {
  AddonPanel,
  type SupportedLanguage,
  type SyntaxHighlighterFormatTypes,
} from 'storybook/internal/components';
import { STORY_PREPARED } from 'storybook/internal/core-events';
import {
  PARAM_KEY,
  SNIPPET_RENDERED,
  shouldWaitForServiceSnippet,
  type StoryDocsCodePanelParameters,
} from 'storybook/internal/docs-tools';
import type { StoryId, StoryPreparedPayload } from 'storybook/internal/types';
import type { StoryDocsService } from 'storybook/open-service';
import { useParameter, useStorybookApi } from 'storybook/manager-api';
import { ignoreSsrWarning, styled, useTheme } from 'storybook/theming/emotion';

import type { SourceParameters } from './blocks/blocks/Source.tsx';
import { SnippetWarning } from './blocks/components/SnippetWarning.tsx';
import { Source } from './blocks/components/Source.tsx';

type SnippetRenderedEvent = {
  id?: StoryId;
  source?: string;
  format?: SyntaxHighlighterFormatTypes;
  language?: SupportedLanguage;
  warning?: string;
  previewOnly?: boolean;
};

type SnippetData = Omit<SnippetRenderedEvent, 'id'>;

type LiveSnippet = ReturnType<StoryDocsService['queries']['liveSnippet']['get']>;

const snippetKey = (id: StoryId, refId?: string) => JSON.stringify([refId, id]);

// Runs at registration, because a snippet can arrive before the panel mounts or shows its story.
export const captureSnippets = (channel: Pick<Channel, 'on'>) => {
  const snippets = new Map<string, SnippetData>();
  channel.on(SNIPPET_RENDERED, function (this: { refId?: string }, event: SnippetRenderedEvent) {
    const { id, source, format, language, warning, previewOnly } = event;
    if (id !== undefined) {
      snippets.set(snippetKey(id, this.refId), { source, format, language, warning, previewOnly });
    }
  });
  // An edited story is prepared again, and may no longer emit a snippet that replaces the old one.
  channel.on(STORY_PREPARED, function (this: { refId?: string }, { id }: StoryPreparedPayload) {
    snippets.delete(snippetKey(id, this.refId));
  });
  return snippets;
};

export const CodePanel = ({
  active,
  channelCache,
  currentStoryId,
  currentRefId,
  storyParameters,
  storyPrepared,
  liveSnippet,
}: {
  active: boolean | undefined;
  channelCache: ReturnType<typeof captureSnippets>;
  currentStoryId: string | undefined;
  currentRefId?: string;
  storyParameters: StoryDocsCodePanelParameters | undefined;
  storyPrepared: boolean | undefined;
  liveSnippet?: LiveSnippet;
}) => {
  const api = useStorybookApi();
  const subscribe = useCallback(
    (onChange: () => void) => {
      api.on(SNIPPET_RENDERED, onChange);
      api.on(STORY_PREPARED, onChange);
      return () => {
        api.off(SNIPPET_RENDERED, onChange);
        api.off(STORY_PREPARED, onChange);
      };
    },
    [api]
  );
  const currentKey = snippetKey(currentStoryId ?? '', currentRefId);
  const codeSnippet: SnippetData =
    useSyncExternalStore(subscribe, () => channelCache.get(currentKey)) ?? {};

  const parameter = useParameter(PARAM_KEY, {
    source: { code: '' } as SourceParameters,
    theme: 'dark',
  });

  const theme = useTheme();
  const isDark = theme.base !== 'light';

  // An emit marked `previewOnly` depends on what only the preview has: a
  // `parameters.docs.source.transform` function, or args the channel cannot carry.
  const shown =
    liveSnippet?.snippet !== undefined && !codeSnippet.previewOnly
      ? { source: liveSnippet.snippet, warning: liveSnippet.warning }
      : codeSnippet;

  const awaitingServiceSnippet = shouldWaitForServiceSnippet(storyParameters, storyPrepared);
  const code =
    parameter.source?.code ||
    shown.source ||
    (awaitingServiceSnippet ? '' : parameter.source?.originalSource);
  // The warning describes the shown snippet, so a `docs.source.code` override retires it.
  const warning = parameter.source?.code ? undefined : shown.warning;

  const language =
    parameter.source?.language ??
    (!parameter.source?.code && shown.source ? codeSnippet.language : undefined);

  return (
    <AddonPanel active={!!active}>
      <SourceStyles>
        <Source
          {...parameter.source}
          code={code}
          language={language}
          format={codeSnippet.format}
          dark={isDark}
        />
        <PositionedSnippetWarning warning={warning} />
      </SourceStyles>
    </AddonPanel>
  );
};

const SourceStyles = styled.div({
  height: '100%',
  position: 'relative',
  [`> :first-child${ignoreSsrWarning}`]: {
    margin: 0,
    height: '100%',
    boxShadow: 'none',
  },
});

const PositionedSnippetWarning = styled(SnippetWarning)({
  position: 'absolute',
  top: 8,
  right: 10,
});
