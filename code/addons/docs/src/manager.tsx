import React, { useEffect } from 'react';

import { logger } from 'storybook/internal/client-logger';
import {
  ADDON_ID,
  PANEL_ID,
  PARAM_KEY,
  shouldSkipStoryDocsEmit,
} from 'storybook/internal/docs-tools';
import { argChanges } from 'storybook/internal/docs-tools/snippets';
import { addons, getService, types, useServiceQuery, useStorybookApi } from 'storybook/manager-api';

import { CodePanel, captureSnippets } from './CodePanel.tsx';

const LiveSnippetCodePanel = (props: Omit<Parameters<typeof CodePanel>[0], 'liveSnippet'>) => {
  const service = getService('core/story-docs', { internal: true });
  // Read through the hook, so an args change renders this again: the panel's `render` does not run
  // again for it.
  const story = useStorybookApi().getCurrentStoryData();
  // A story of a composed Storybook has its story docs in that Storybook. A story with a
  // `parameters.docs.source.transform` shows the snippet the preview emits: only the preview can
  // run that function.
  const isStory =
    story?.type === 'story' &&
    !story.refId &&
    !shouldSkipStoryDocsEmit(story.parameters) &&
    !story.parameters?.__hasSourceTransform;
  const componentId = isStory ? story.id.split('--')[0] : undefined;

  // Loads only missing story docs: in dev the server's story docs sync to the manager, and a load
  // would extract them again. Static story docs do not sync, so there the manager fetches its own.
  useEffect(() => {
    if (
      componentId === undefined ||
      service.queries.storyDocs.get({ id: componentId, scope: 'all' })
    ) {
      return;
    }
    service.queries.storyDocs.loaded({ id: componentId, scope: 'all' }).catch((error: unknown) => {
      logger.debug(`Story docs of ${componentId} unavailable: ${String(error)}`);
    });
  }, [service, componentId]);

  const { data } = useServiceQuery(service.queries.liveSnippet, {
    storyId: story?.id ?? '',
    ...argChanges({
      unmappedArgs: (story?.type === 'story' && story.args) || {},
      initialArgs: (story?.type === 'story' && story.initialArgs) || {},
    }),
  });

  return (
    <CodePanel
      {...props}
      currentStoryId={story?.id}
      currentRefId={story?.refId}
      liveSnippet={isStory ? data : undefined}
    />
  );
};

addons.register(ADDON_ID, (api) => {
  const channel = api.getChannel();
  const channelCache = channel ? captureSnippets(channel) : undefined;

  addons.add(PANEL_ID, {
    title: 'Code',
    type: types.PANEL,
    paramKey: PARAM_KEY,
    disabled: (parameters) => parameters?.docs?.codePanel === false,
    match: ({ viewMode }) => viewMode === 'story',
    render: ({ active }) => {
      const currentStory = api.getCurrentStoryData();
      const props = {
        currentStoryId: currentStory?.id,
        currentRefId: currentStory?.refId,
        storyParameters: currentStory?.parameters,
        storyPrepared: currentStory?.prepared,
        channelCache,
        active,
      };

      return globalThis.FEATURES?.docgenServer &&
        globalThis.FEATURES.experimentalLiveServerSnippets ? (
        <LiveSnippetCodePanel {...props} />
      ) : (
        <CodePanel {...props} />
      );
    },
  });
});
