import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import {
  SET_GLOBALS,
  STORY_CHANGED,
  STORY_FINISHED,
  STORY_PREPARED,
} from 'storybook/internal/core-events';
import type { ArgTypes, DocgenPayload, StoryId } from 'storybook/internal/types';

import { dequal as deepEqual } from 'dequal';
import { mergeServiceArgTypes } from '../../docs-tools/argTypes/docgenServiceArgTypes.ts';
import {
  addons,
  useArgTypes,
  useArgs,
  useChannel,
  useGlobals,
  useParameter,
  useServiceQuery,
  useStorybookApi,
  useStorybookState,
} from 'storybook/manager-api';
import type { DocgenService } from 'storybook/open-service';
import { styled } from 'storybook/theming/emotion';

import {
  ArgsTable,
  type SortType,
} from '../../../../addons/docs/src/blocks/components/ArgsTable/ArgsTable.tsx';
import type { PresetColor } from '../../../../addons/docs/src/blocks/controls/types.ts';
import { PARAM_KEY } from '../constants.ts';
import { SaveStory } from './SaveStory.tsx';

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
  sort?: SortType;
  expanded?: boolean;
  presetColors?: PresetColor[];
  disableSaveFromUI?: boolean;
}

interface ControlsPanelProps {
  saveStory: () => Promise<unknown>;
  createStory: (storyName: string) => Promise<unknown>;
  docgenService?: DocgenService;
  docgenGate?: DocgenGate;
}

export interface DocgenGate {
  subscribe: (onChange: () => void) => () => void;
  isReached: (storyId: StoryId, refId?: string) => boolean;
}

const isDocgenRequestedAtStoryPrepared = () => globalThis.DOCGEN_STORY_PREPARED === true;

const noGate: DocgenGate = { subscribe: () => () => {}, isReached: () => false };

interface DocgenGateChannel {
  on: (type: string, listener: (...args: any[]) => void) => void;
  last?: (type: string) => { id?: StoryId; storyId?: StoryId }[] | undefined;
}

// With `oneFrame`, the channel is that of a single frame, whichever Storybook it shows.
export function trackDocgenGate(
  channel: DocgenGateChannel,
  { oneFrame = false }: { oneFrame?: boolean } = {}
): DocgenGate {
  const reached = new Map<string, StoryId | undefined>();
  const listeners = new Set<() => void>();
  const keyOf = (refId?: string) => (oneFrame ? '' : (refId ?? ''));
  const set = (frame: { refId?: string } | undefined, storyId?: StoryId) => {
    reached.set(keyOf(frame?.refId), storyId);
    listeners.forEach((listener) => listener());
  };
  if (oneFrame) {
    // Followed late, the channel still knows what its frame last brought to the gate.
    const [last] =
      channel.last?.(isDocgenRequestedAtStoryPrepared() ? STORY_PREPARED : STORY_FINISHED) ?? [];
    reached.set('', isDocgenRequestedAtStoryPrepared() ? last?.id : last?.storyId);
  }
  channel.on(STORY_PREPARED, function onPrepared(this: { refId?: string }, payload) {
    if (isDocgenRequestedAtStoryPrepared()) {
      set(this, payload?.id);
    }
  });
  channel.on(STORY_FINISHED, function onFinished(this: { refId?: string }, payload) {
    if (!isDocgenRequestedAtStoryPrepared()) {
      set(this, payload?.storyId);
    }
  });
  channel.on(STORY_CHANGED, function onChanged(this: { refId?: string }) {
    set(this);
  });
  channel.on(SET_GLOBALS, function onNewDocument(this: { refId?: string }) {
    set(this);
  });
  return {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    isReached: (storyId, refId) => reached.get(keyOf(refId)) === storyId,
  };
}

const frameGates = new WeakMap<DocgenGateChannel, DocgenGate>();

// A panel bound to one preview frame follows that frame's gate, not the page's.
function useDocgenGate(pageGate: DocgenGate | undefined): DocgenGate | undefined {
  const channel = useStorybookApi().getChannel?.();
  if (!channel || channel === addons.getChannel()) {
    return pageGate;
  }
  let gate = frameGates.get(channel);
  if (!gate) {
    gate = trackDocgenGate(channel, { oneFrame: true });
    frameGates.set(channel, gate);
  }
  return gate;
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

function ControlsPanelTable({
  rows,
  isLoading,
  saveStory,
  createStory,
}: ControlsPanelProps & { rows: ArgTypes; isLoading: boolean }) {
  const [args, updateArgs, resetArgs, initialArgs] = useArgs();
  const [globals] = useGlobals();
  const {
    expanded,
    sort,
    presetColors,
    disableSaveFromUI = false,
  } = useParameter<ControlsParameters>(PARAM_KEY, {});
  const { path } = useStorybookState();
  const api = useStorybookApi();
  const storyData = api.getCurrentStoryData();

  const hasControls = hasAnyControl(rows);
  const withPresetColors = applyPresetColors(rows, presetColors);

  const hasUpdatedArgs = useMemo(
    () => !!args && !!initialArgs && !deepEqual(clean(args), clean(initialArgs)),
    [args, initialArgs]
  );

  const showSaveFromUI =
    hasControls &&
    storyData.type === 'story' &&
    storyData.subtype !== 'test' &&
    // The file of a composed story is not in this project.
    !storyData.refId &&
    hasUpdatedArgs &&
    globalThis.CONFIG_TYPE === 'DEVELOPMENT' &&
    disableSaveFromUI !== true;

  return (
    <AddonWrapper showSaveFromUI={showSaveFromUI}>
      <ArgsTable
        key={path} // resets state when switching stories
        compact={!expanded && hasControls}
        rows={withPresetColors}
        args={args}
        globals={globals}
        updateArgs={updateArgs}
        resetArgs={resetArgs}
        inAddonPanel
        sort={sort}
        isLoading={isLoading}
      />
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
function useStoryDocgenGateReady(
  storyId: StoryId,
  refId: string | undefined,
  docgenGate: DocgenGate = noGate
): boolean {
  const isDevelopment = globalThis.CONFIG_TYPE === 'DEVELOPMENT';
  const requestAtStoryPrepared = isDocgenRequestedAtStoryPrepared();
  // Key readiness by the story it was opened for, and its Storybook, since a composed story can share
  // its id with one of the host (derived during render, not via an effect). On a story switch this is
  // immediately false for the new story, so we never render one frame with a stale `ready=true` that
  // would mount the query before the new story emits its gate event.
  const readyKey = `${refId ?? ''}\u0000${storyId}`;
  const [readyFor, setReadyFor] = useState<string | null>(null);
  // The frame can reach the gate before this panel mounts, e.g. before a composed entry loads.
  const reachedWithoutPanel = useSyncExternalStore(docgenGate.subscribe, () =>
    docgenGate.isReached(storyId, refId)
  );
  const ready = !isDevelopment || readyFor === readyKey || reachedWithoutPanel;

  // STORY_PREPARED carries `{ id }`; STORY_FINISHED carries `{ storyId }`.
  const gateEvent = requestAtStoryPrepared ? STORY_PREPARED : STORY_FINISHED;
  useChannel(
    {
      [gateEvent]: function onGateEvent(
        this: { refId?: string } | undefined,
        payload: { id?: StoryId; storyId?: StoryId }
      ) {
        const eventStoryId = requestAtStoryPrepared ? payload?.id : payload?.storyId;
        // Another Storybook can show a story with the same id.
        if (eventStoryId === storyId && this?.refId === refId) {
          setReadyFor(readyKey);
        }
      },
    },
    [storyId, refId, requestAtStoryPrepared, gateEvent]
  );

  return ready;
}

function ServiceControlsPanel({
  docgenService,
  docgenGate,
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
  const gateReady = useStoryDocgenGateReady(
    storyData.id,
    storyData.refId,
    useDocgenGate(docgenGate)
  );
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
        isLoading={!isStoryPrepared || (isDocgenLoading && !hasAnyControl(rows))}
      />
    </>
  );
}

export const ControlsPanel = ({ docgenService, docgenGate, ...props }: ControlsPanelProps) => {
  const api = useStorybookApi();

  // The selection can be ahead of its entry, as on a composed Storybook whose index is loading.
  if (!api.getCurrentStoryData()) {
    return null;
  }

  if (docgenService) {
    return (
      <ServiceControlsPanel {...props} docgenService={docgenService} docgenGate={docgenGate} />
    );
  }

  return <LegacyControlsPanel {...props} />;
};
