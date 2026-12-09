import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { framedPreview, useElementControls, useStoryCode } from 'storybook/internal/components';
import { STORY_FINISHED, STORY_PREPARED } from 'storybook/internal/core-events';
import type { ArgTypes, DocgenPayload, StoryId } from 'storybook/internal/types';

import { dequal as deepEqual } from 'dequal';
import { mergeServiceArgTypes } from '../../docs-tools/argTypes/docgenServiceArgTypes.ts';
import {
  useArgTypes,
  useArgs,
  useChannel,
  useGlobals,
  useParameter,
  useServiceQuery,
  useStorybookApi,
  useStorybookState,
} from 'storybook/manager-api';
import type {
  DocgenService,
  StoryComponentsService,
  StoryDocsService,
} from 'storybook/open-service';
import { styled } from 'storybook/theming/emotion';

import {
  ArgsTable,
  type SortType,
} from '../../../../addons/docs/src/blocks/components/ArgsTable/ArgsTable.tsx';
import type { PresetColor } from '../../../../addons/docs/src/blocks/controls/types.ts';
import { PARAM_KEY } from '../constants.ts';
import { SaveStory } from './SaveStory.tsx';
import { StoryDocs } from './StoryDocs.tsx';

// Remove undefined values (top-level only)
const clean = (obj: { [key: string]: any }) =>
  Object.entries(obj).reduce(
    (acc, [key, value]) => (value !== undefined ? Object.assign(acc, { [key]: value }) : acc),
    {} as typeof obj
  );

// True when at least one row carries an interactive control, i.e. the args table renders rows instead
// of its "No controls" empty state. Used to decide between showing controls and the loading skeleton
// while docgen for the story is still pending, so the empty state never flashes before docgen lands.
const hasAnyControl = (rows: ArgTypes) => Object.values(rows).some((arg) => arg?.control);

const AddonWrapper = styled.div<{ showSaveFromUI: boolean }>(({ showSaveFromUI, theme }) => ({
  // `minHeight` (not `height`) so the wrapper fills a short panel but grows with tall
  // content; otherwise a fixed height clips the bottom padding into the middle of the
  // scrolled content and the save bar overlaps the last control (#34531).
  minHeight: '100%',
  paddingBottom: showSaveFromUI ? 41 : 0,
  backgroundColor: theme.background.content,

  table: {
    backgroundColor: theme.background.app,
  },
}));

interface ControlsParameters {
  disable?: boolean;
  sort?: SortType;
  expanded?: boolean;
  presetColors?: PresetColor[];
  disableSaveFromUI?: boolean;
}

interface ControlsPanelProps {
  saveStory: () => Promise<unknown>;
  createStory: (storyName: string) => Promise<unknown>;
  docgenService?: DocgenService;
  storyDocsService?: StoryDocsService;
  storyComponentsService?: StoryComponentsService;
}

function applyPresetColors(rows: ArgTypes, presetColors: PresetColor[] | undefined) {
  const withPresetColors = Object.entries(rows).reduce((acc, [key, arg]) => {
    const control = arg?.control;

    if (typeof control !== 'object' || control?.type !== 'color' || control?.presetColors) {
      acc[key] = arg;
    } else {
      acc[key] = { ...arg, control: { ...control, presetColors } };
    }
    return acc;
  }, {} as ArgTypes);

  return withPresetColors;
}

// `componentName` is what the story's code calls the component that `rows` are the props of.
function ControlsPanelTable({
  rows,
  componentName,
  isLoading,
  saveStory,
  createStory,
  storyDocsService,
  storyComponentsService,
}: ControlsPanelProps & { rows: ArgTypes; componentName?: string; isLoading: boolean }) {
  const [args, updateArgs, resetArgs, initialArgs] = useArgs();
  const [globals] = useGlobals();
  const {
    disable,
    expanded,
    sort,
    presetColors,
    disableSaveFromUI = false,
  } = useParameter<ControlsParameters>(PARAM_KEY, {});
  const { path } = useStorybookState();
  const api = useStorybookApi();
  const storyData = api.getCurrentStoryData();

  // Code is asked of the preview only where it is live, the only code that can be typed in. What
  // the service answered for another story says nothing of this one.
  const [heard, setHeard] = useState<{ storyId: StoryId; markup?: string }>();
  const onLive = useCallback(
    (live: boolean, markup: string | undefined) =>
      setHeard({ storyId: storyData.id, ...(live && { markup }) }),
    [storyData.id]
  );
  const answered = heard?.storyId === storyData.id;
  const liveCode = answered ? heard.markup : undefined;
  // A story of a composed Storybook has its code in that Storybook's preview, and may share an id
  // with a story of this one.
  const storyCode = useStoryCode(
    storyData.id,
    framedPreview,
    api,
    liveCode !== undefined && !storyData.refId,
    storyComponentsService
  );
  const controls = useElementControls(
    storyData.id,
    storyCode,
    disable
      ? undefined
      : {
          component:
            componentName === undefined ? undefined : { name: componentName, argTypes: rows },
          parameters: storyData.parameters,
          code: storyData.refId ? undefined : liveCode,
          components: storyComponentsService,
          inferRows: mergeServiceArgTypes,
        }
  );
  const element = 'name' in controls ? controls : undefined;
  const shownRows = element?.rows ?? rows;
  const hasControls = hasAnyControl(shownRows);

  const hasUpdatedArgs = useMemo(
    () => !!args && !!initialArgs && !deepEqual(clean(args), clean(initialArgs)),
    [args, initialArgs]
  );

  const showSaveFromUI =
    !disable &&
    hasControls &&
    storyData.type === 'story' &&
    storyData.subtype !== 'test' &&
    hasUpdatedArgs &&
    globalThis.CONFIG_TYPE === 'DEVELOPMENT' &&
    disableSaveFromUI !== true;

  return (
    <AddonWrapper showSaveFromUI={showSaveFromUI}>
      {storyData.type === 'story' && (
        <StoryDocs
          key={`docs:${storyData.id}`}
          story={storyData}
          service={storyDocsService}
          storyCode={storyCode}
          onLive={onLive}
          resets={disable}
        />
      )}
      {!disable && (
        <ArgsTable
          key={path} // resets state when switching stories
          compact={!expanded && hasControls}
          rows={applyPresetColors(shownRows, presetColors)}
          args={element?.args ?? args}
          globals={globals}
          updateArgs={element?.updateArgs ?? updateArgs}
          resetArgs={storyCode.resetWith(resetArgs)}
          codeEdited={storyCode.edited}
          off={'off' in controls && controls.off}
          element={element?.name}
          inAddonPanel
          // What the tag writes comes first, in the order it writes it.
          sort={element ? 'none' : sort}
          // The controls of an element are drawn once they are read, so no other rows come first:
          // a story without args has them from the start, once the service gave its code.
          isLoading={
            isLoading ||
            ('loading' in controls && controls.loading) ||
            (Boolean(storyDocsService) &&
              storyData.type === 'story' &&
              !storyData.refId &&
              !storyData.parameters?.__isArgsStory &&
              !answered)
          }
        />
      )}
      {showSaveFromUI && <SaveStory {...{ resetArgs, saveStory, createStory }} />}
    </AddonWrapper>
  );
}

function LegacyControlsPanel(props: ControlsPanelProps) {
  const [isLoading, setIsLoading] = useState(true);
  const rows = useArgTypes();
  const { refs, previewInitialized } = useStorybookState();
  const api = useStorybookApi();
  const storyData = api.getCurrentStoryData();

  // Stories from a composed ref track their own `previewInitialized` flag; the host's
  // global flag stays false for them, so read the ref's flag when on a ref story (#34553).
  const isPreviewInitialized = storyData?.refId
    ? !!refs[storyData.refId]?.previewInitialized
    : previewInitialized;

  // If the story is prepared, then show the args table and reset the loading state
  useEffect(() => {
    if (isPreviewInitialized) {
      setIsLoading(false);
    }
  }, [isPreviewInitialized]);

  return <ControlsPanelTable {...props} rows={rows} isLoading={isLoading} />;
}

// Mounted only once the docgen gate opens, because subscribing starts the load. It reports upward so the
// table below keeps its position, and its control state, when the gate opens.
function DocgenQuery({
  docgenService,
  id,
  onChange,
}: {
  docgenService: DocgenService;
  id: string;
  onChange: (state: { payload?: DocgenPayload; isInitialLoading: boolean }) => void;
}) {
  const { data, isInitialLoading } = useServiceQuery(docgenService.queries.docgen, { id });
  useEffect(() => {
    onChange({ payload: data, isInitialLoading });
  }, [data, isInitialLoading, onChange]);
  return null;
}

// Tracks whether it is safe to query docgen for the selected story, gating the CPU-bound worker
// extraction out of the first-render window so it never starves the dev server's bundling or the
// preview's render/paint. The gate resets on every story change.
//
// In a static build there is no bundling to contend with and docgen is precomputed JSON, so the gate
// is open from the start. In dev it opens once the story reaches a safe point in its lifecycle:
// STORY_FINISHED by default, or — with the STORYBOOK_DOCGEN_STORY_PREPARED env var — the earlier
// STORY_PREPARED (the story module has been delivered to the browser, before it mounts and paints),
// trading a slice of the first-render budget for an earlier Controls population. The server reads the
// env var and injects it into the manager as the DOCGEN_STORY_PREPARED global so it can be evaluated
// per project.
function useStoryDocgenGateReady(storyId: StoryId): boolean {
  const isDevelopment = globalThis.CONFIG_TYPE === 'DEVELOPMENT';
  const requestAtStoryPrepared = globalThis.DOCGEN_STORY_PREPARED === true;
  // Key readiness by the story it was opened for (derived during render, not via an effect). On a
  // story switch this is immediately false for the new id, so we never render one frame with a stale
  // `ready=true` that would mount the query before the new story emits its gate event.
  const [readyStoryId, setReadyStoryId] = useState<StoryId | null>(null);
  const ready = !isDevelopment || readyStoryId === storyId;

  // STORY_PREPARED carries `{ id }`; STORY_FINISHED carries `{ storyId }`.
  const gateEvent = requestAtStoryPrepared ? STORY_PREPARED : STORY_FINISHED;
  useChannel(
    {
      [gateEvent]: (payload: { id?: StoryId; storyId?: StoryId }) => {
        const eventStoryId = requestAtStoryPrepared ? payload?.id : payload?.storyId;
        if (eventStoryId === storyId) {
          setReadyStoryId(storyId);
        }
      },
    },
    [storyId, requestAtStoryPrepared, gateEvent]
  );

  return ready;
}

function ServiceControlsPanel({
  docgenService,
  ...props
}: ControlsPanelProps & { docgenService: DocgenService }) {
  const api = useStorybookApi();
  const storyData = api.getCurrentStoryData();
  const [, , , initialArgs] = useArgs();
  // Custom argTypes (project + meta + story annotations) for the selected story arrive over the
  // channel via STORY_PREPARED. With docgenServer, prepareStory skips second-pass
  // enhancers so these stay annotation-only; mergeServiceArgTypes layers them on server docgen.
  const customArgTypes = useArgTypes();
  const id = storyData.id.split('--')[0];
  const isStory = storyData.type === 'story';
  // In a static build docgen is precomputed and there is no gate, so the loading decision must not
  // hang on `prepared` — treat non-development as always prepared. In dev this is unchanged.
  const isDevelopment = globalThis.CONFIG_TYPE === 'DEVELOPMENT';
  const isStoryPrepared = !isDevelopment || (isStory ? storyData.prepared : true);
  // Docs entries don't emit the story lifecycle events the gate listens for, so it only applies to
  // actual stories; everything else queries docgen right away.
  const gateReady = useStoryDocgenGateReady(storyData.id);
  const queryReady = !isStory || gateReady;

  const [docgen, setDocgen] = useState<{
    id: string;
    payload?: DocgenPayload;
    isInitialLoading: boolean;
  }>();
  const onDocgenChange = useCallback(
    (state: { payload?: DocgenPayload; isInitialLoading: boolean }) => setDocgen({ id, ...state }),
    [id]
  );
  const current = queryReady && docgen?.id === id ? docgen : undefined;
  const docgenPayload = current?.payload;

  // The manager Controls panel only ever shows the main component's rows; subcomponent tabs are a
  // docs-blocks-only feature, so this intentionally ignores `payload.subcomponents` to match the
  // legacy panel's behavior.
  const docgenResolved = !!current && !current.isInitialLoading;
  const rows = useMemo(
    () =>
      docgenResolved
        ? mergeServiceArgTypes({
            payload: docgenPayload,
            storyId: storyData.id,
            parameters: storyData.parameters,
            initialArgs,
            customArgTypes,
          })
        : customArgTypes,
    [docgenResolved, docgenPayload, initialArgs, storyData.id, storyData.parameters, customArgTypes]
  );

  // Keep the skeleton up only while there is genuinely nothing to show: the story isn't prepared, or
  // docgen hasn't resolved yet and there are no annotation controls to fall back on. Once docgen
  // resolves (even to nothing) the table or its "No controls" empty state is the real answer.
  const isDocgenLoading = !docgenResolved;

  return (
    <>
      {queryReady && (
        <DocgenQuery docgenService={docgenService} id={id} onChange={onDocgenChange} />
      )}
      <ControlsPanelTable
        {...props}
        rows={rows}
        componentName={docgenPayload?.codeName ?? docgenPayload?.name}
        isLoading={!isStoryPrepared || (isDocgenLoading && !hasAnyControl(rows))}
      />
    </>
  );
}

export const ControlsPanel = ({ docgenService, ...props }: ControlsPanelProps) => {
  if (docgenService) {
    return <ServiceControlsPanel {...props} docgenService={docgenService} />;
  }

  return <LegacyControlsPanel {...props} />;
};
