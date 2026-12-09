import React, { useEffect, useState } from 'react';

import { logger } from 'storybook/internal/client-logger';
import { StoryCode, useCodeCaret, type useStoryCode } from 'storybook/internal/components';
import type { API_StoryEntry, API_TestEntry, StoryId } from 'storybook/internal/types';

import Markdown from 'markdown-to-jsx';
import { addons, useChannel, useParameter, useServiceQuery } from 'storybook/manager-api';
import type { StoryDocsService } from 'storybook/open-service';
import { styled } from 'storybook/theming/emotion';
import { dedent } from 'ts-dedent';

import { PARAM_KEY, SNIPPET_RENDERED, SourceType } from '../../docs-tools/shared.ts';
import { argChanges } from '../../docs-tools/snippetTemplate.ts';
import { shouldSkipStoryDocsEmit } from '../../docs-tools/storyDocsCodePanel.ts';

type Story = API_StoryEntry | API_TestEntry;

interface StoryDocsProps {
  story: Story;
  storyCode: ReturnType<typeof useStoryCode>;
  /** Gives the code a reset of its own, where the story's controls are not there to put it back. */
  resets?: boolean;
}

export interface DocsParameter {
  disable?: boolean;
  codePanel?: boolean;
  lang?: string;
  description?: { story?: string };
  source?: { code?: string; language?: string; originalSource?: string; type?: SourceType };
}

interface EmittedSnippet {
  id?: StoryId;
  source?: string;
  language?: string;
  previewOnly?: boolean;
  /** `false` for code that reads as it is: nothing takes the indent off its lines. */
  format?: unknown;
}

// What the story-docs service says of a story: how it is drawn, and what its file says of it.
// `loading` says it is still to answer.
interface ServiceDocs {
  markup?: string;
  // The markup for a place without room for 80 columns, where it differs.
  narrow?: string;
  // The markup follows the story's args: it is how the story is drawn.
  live?: boolean;
  description?: string;
  loading?: boolean;
}

const showsCode = (docs: DocsParameter | undefined) => docs?.codePanel !== false && !docs?.disable;

// Whether a story's parameters leave it code to show on its story page.
export const hasStoryCode = (docs: DocsParameter | undefined) =>
  showsCode(docs) && Boolean(docs?.source?.code || docs?.source?.originalSource);

const Description = styled.div(({ theme }) => ({
  padding: '12px 16px',
  borderBottom: `1px solid ${theme.appBorderColor}`,
  color: theme.color.defaultText,
  fontSize: theme.typography.size.s2 - 1,
  lineHeight: '20px',
  '> :first-child': { marginTop: 0 },
  '> :last-child': { marginBottom: 0 },
  p: { margin: '0 0 8px' },
  a: { color: theme.color.secondary },
  code: {
    padding: '1px 4px',
    borderRadius: 3,
    border: `1px solid ${theme.appBorderColor}`,
    fontFamily: theme.typography.fonts.mono,
    fontSize: '0.92em',
  },
}));

const Code = styled(StoryCode)(({ theme }) => ({
  borderBottom: `1px solid ${theme.appBorderColor}`,
}));

const NOT_EMITTED: EmittedSnippet = {};

// The snippet the preview last emitted for the story, or `NOT_EMITTED`: what its renderer made of
// it while it rendered, or, marked `previewOnly`, the service's markup with what only the preview
// has, a `transform` or args the channel cannot carry.
// Only the Storybook that has the story speaks for it: a composed one names it by its `refId`.
function useEmittedSnippet(storyId: StoryId, refId: string | undefined): EmittedSnippet {
  const [emitted, setEmitted] = useState<EmittedSnippet>(() => {
    const last: EmittedSnippet | undefined = addons.getChannel().last(SNIPPET_RENDERED)?.[0];
    return last?.id === storyId ? last : NOT_EMITTED;
  });
  useChannel(
    {
      [SNIPPET_RENDERED]: function (this: { refId?: string } | undefined, event: EmittedSnippet) {
        // A slow emit of the story that was open before can arrive after this one opened.
        if (this?.refId === refId && (event.id === undefined || event.id === storyId)) {
          setEmitted(event);
        }
      },
    },
    [storyId, refId]
  );
  return emitted;
}

function StoryDocsView({
  story,
  service,
  storyCode: { said, edited, components, update, reset },
  resets,
}: StoryDocsProps & { service?: ServiceDocs }) {
  const parameter = useParameter<DocsParameter>(PARAM_KEY, {}) ?? {};
  const emitted = useEmittedSnippet(story.id, story.refId);
  const fromService = service?.markup !== undefined && !emitted.previewOnly;
  const shown = fromService ? service.markup : emitted.source;
  const authored = parameter.source?.code;
  // The service says how the story is drawn a moment after the page stands, and the story's source
  // as written does not stand in for it meanwhile. That is all the code waits for: an emit of the
  // preview replaces the code when it comes.
  const awaited = Boolean(service?.loading) && !shown;
  // A story that asks for its snippet waits for its renderer to emit it, unless the service reads
  // how stories are drawn: then the renderer emits none, and the story as written stands in.
  const written =
    awaited || (parameter.source?.type === SourceType.DYNAMIC && !service)
      ? undefined
      : parameter.source?.originalSource;
  const code = authored || shown || written || '';
  // A provider prints its markup as it reads by itself. Other code keeps the indent it was written
  // at.
  const reads = !authored && Boolean(shown) && (fromService || emitted.format === false);
  const description = parameter.description?.story ?? service?.description;
  const drawn = reads ? code : dedent(code);
  // Code that is how the story is drawn can be typed in, where the story's preview says so.
  const editable = !authored && fromService && Boolean(service?.live) && said && !said.readOnly;
  const narrow = !authored && fromService && said?.code === undefined ? service?.narrow : undefined;
  const onCaret = useCodeCaret(
    story.id,
    editable && showsCode(parameter) ? drawn : undefined,
    !authored && fromService ? service?.narrow : undefined
  );

  return (
    <>
      {description && (
        <Description lang={parameter.lang} data-testid="story-description">
          {/* Markdown only: the description of a composed Storybook's story is drawn here too. */}
          <Markdown options={{ forceBlock: true, disableParsingRawHTML: true }}>
            {description}
          </Markdown>
        </Description>
      )}
      {/* Code that is still to come keeps its place, so the controls do not move when it comes. */}
      {(code || awaited) && showsCode(parameter) && (
        <Code
          code={said?.code ?? drawn}
          narrow={narrow}
          // Code typed back to how the story is drawn is no edit.
          onChange={
            editable
              ? (typed) => (typed === drawn || typed === narrow ? reset() : update(typed))
              : undefined
          }
          onCaret={onCaret}
          components={components}
          onReset={resets && edited ? reset : undefined}
          // The controls stand right under it.
          collapsible
          error={said?.error?.message}
          // The story's source as written is JavaScript, whatever its markup is written in.
          language={
            code && code === written ? 'jsx' : (parameter.source?.language ?? emitted.language)
          }
          ariaLabel={`Code of ${story.name}`}
        />
      )}
    </>
  );
}

type OnLive = (live: boolean, markup: string | undefined) => void;

function ServiceStoryDocs({
  story,
  service,
  onLive,
  ...props
}: StoryDocsProps & { service: StoryDocsService; onLive?: OnLive }) {
  const componentId = story.id.split('--')[0];
  const { storyDocs } = service.queries;

  // Loads only missing story docs: in dev the server's story docs sync to the manager, and a load
  // would extract them again. Static story docs do not sync, so there the manager fetches its own.
  // The load settles whether the story renders or not, so the code does not wait for the preview.
  const [loading, setLoading] = useState(() => !storyDocs.get({ id: componentId, scope: 'all' }));
  useEffect(() => {
    if (!loading) {
      return;
    }
    storyDocs
      .loaded({ id: componentId, scope: 'all' })
      .catch((error: unknown) => {
        logger.debug(`Story docs of ${componentId} unavailable: ${String(error)}`);
      })
      .then(() => setLoading(false));
  }, [storyDocs, componentId, loading]);

  const { data, isPending } = useServiceQuery(service.queries.liveSnippet, {
    storyId: story.id,
    ...argChanges({ unmappedArgs: story.args, initialArgs: story.initialArgs }),
  });
  const description = storyDocs.get({ id: componentId, scope: 'all' })?.stories[story.id]
    ?.description;
  // Markup that leaves out some of what the story draws follows its args, and is only shown.
  const live = Boolean(
    story.prepared && !shouldSkipStoryDocsEmit(story.parameters) && data?.live && !data.partial
  );
  const markup = live ? data?.markup : undefined;
  const settled = story.prepared && !isPending;
  useEffect(() => {
    if (settled) {
      onLive?.(live, markup);
    }
  }, [onLive, settled, live, markup]);

  return (
    <StoryDocsView
      story={story}
      // The parameters of a story say whether it shows code, and whose: until the story is
      // prepared they are not known, so nothing of the service shows.
      service={
        story.prepared
          ? {
              ...(!shouldSkipStoryDocsEmit(story.parameters) && { ...data, live, loading }),
              ...(description && { description }),
            }
          : undefined
      }
      {...props}
    />
  );
}

// What a story's file says of it, and how it is drawn: its description and its code, which stand
// above its controls. `service` is the story-docs service where the server reads the stories;
// without it, the code is what the story's renderer emits while it renders. A story of a composed
// Storybook has its story docs in that Storybook, whose preview emits its markup. `storyCode` is the
// code typed for the story, which takes the place of its code, and `onLive` hears, once the service
// answered, whether the code shown is live, the only code that can be typed in, and that code. Give
// it a key by story.
export const StoryDocs = ({
  service,
  onLive,
  ...props
}: StoryDocsProps & { service?: StoryDocsService; onLive?: OnLive }) =>
  service && !props.story.refId ? (
    <ServiceStoryDocs service={service} onLive={onLive} {...props} />
  ) : (
    <StoryDocsView {...props} />
  );
