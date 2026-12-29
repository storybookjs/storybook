import { logger } from 'storybook/internal/client-logger';
import {
  CURRENT_STORY_WAS_SET,
  DOCS_PREPARED,
  GLOBALS_UPDATED,
  NAVIGATE_URL,
  PRELOAD_ENTRIES,
  type PreloadEntriesPayload,
  type PreloadSource,
  PREVIEW_KEYDOWN,
  SET_CURRENT_STORY,
  STORY_CHANGED,
  STORY_ERRORED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_RENDER_PHASE_CHANGED,
  STORY_SPECIFIED,
  STORY_THREW_EXCEPTION,
  STORY_UNCHANGED,
  UPDATE_QUERY_PARAMS,
} from 'storybook/internal/core-events';
import {
  CalledPreviewMethodBeforeInitializationError,
  EmptyIndexError,
  MdxFileWithNoCsfReferencesError,
  NoStoryMatchError,
} from 'storybook/internal/preview-errors';
import type {
  Args,
  Globals,
  ModuleImportFn,
  PreparedStory,
  ProjectAnnotations,
  Renderer,
  StoryId,
  StoryIndex,
  ViewMode,
} from 'storybook/internal/types';

import invariant from 'tiny-invariant';

import { Tag } from '../../../shared/constants/tags.ts';
import { getService } from '../../../shared/open-service/preview.ts';
import { isMdxEntry } from '../../../shared/utils/story-index-filters.ts';
import { argTypesForValidation } from '../store/ArgsStore.ts';
import type { StorySpecifier } from '../store/StoryIndexStore.ts';
import type { MaybePromise } from './Preview.tsx';
import { Preview } from './Preview.tsx';
import type { Selection, SelectionStore } from './SelectionStore.ts';
import type { View } from './View.ts';
import { shouldAutoplay } from './embedMode.ts';
import { getEmbedResizeViewport } from './getEmbedResizeViewport.ts';
import { CsfDocsRender } from './render/CsfDocsRender.ts';
import { MdxDocsRender } from './render/MdxDocsRender.ts';
import { StoryRender } from './render/StoryRender.ts';
import { setupContentResizeBroadcast } from './setupContentResizeBroadcast.ts';
import { setupStoryFreezer } from './setupStoryFreezer.ts';

const globalWindow = globalThis;

export const DOCGEN_PERSISTED_ARGS_TIMEOUT_MS = 5_000;

/** Whether the preview runs inside a frame of the manager, which navigates landmarks on F6. */
function isEmbedded() {
  return !!globalWindow.parent && globalWindow.parent !== globalWindow.self;
}

function focusInInput(event: Event) {
  const target = ((event.composedPath && event.composedPath()[0]) || event.target) as Element;
  return (
    /input|textarea|select/i.test(target.tagName) || target.getAttribute('contenteditable') !== null
  );
}

function shouldIgnoreEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') {
    return false;
  }
  if (event.defaultPrevented) {
    return true;
  }
  // Native dialogs can close on Escape without preventing the keydown's default action.
  const path = event.composedPath ? event.composedPath() : [event.target];
  return path.some(
    (node) => (node as Element).tagName === 'DIALOG' && (node as Element).matches(':modal')
  );
}

type PossibleRender<TRenderer extends Renderer> =
  | StoryRender<TRenderer>
  | CsfDocsRender<TRenderer>
  | MdxDocsRender<TRenderer>;

function isStoryRender<TRenderer extends Renderer>(
  r: PossibleRender<TRenderer>
): r is StoryRender<TRenderer> {
  return r.type === 'story';
}

function isDocsRender<TRenderer extends Renderer>(
  r: PossibleRender<TRenderer>
): r is CsfDocsRender<TRenderer> | MdxDocsRender<TRenderer> {
  return r.type === 'docs';
}

function isCsfDocsRender<TRenderer extends Renderer>(
  r: PossibleRender<TRenderer>
): r is CsfDocsRender<TRenderer> {
  return isDocsRender(r) && r.subtype === 'csf';
}

export class PreviewWithSelection<TRenderer extends Renderer> extends Preview<TRenderer> {
  currentSelection?: Selection;

  currentRender?: PossibleRender<TRenderer>;

  private mountedRender?: PossibleRender<TRenderer>;

  // The render on the page, unless a story that failed to load replaced it.
  private shownRender?: PossibleRender<TRenderer>;

  private pendingPreloads = new Map<PreloadSource | undefined, PreloadEntriesPayload>();

  private preloadsDrained: Promise<void> | null = null;

  constructor(
    public importFn: ModuleImportFn,

    public getProjectAnnotations: () => MaybePromise<ProjectAnnotations<TRenderer>>,

    public selectionStore: SelectionStore,

    public view: View<TRenderer['canvasElement']>
  ) {
    // We need to call initialize ourself (i.e. stop super() from doing it, with false)
    // because otherwise this.view will not get set in time.
    super(importFn, getProjectAnnotations, undefined, false);
    this.initialize();
  }

  setupListeners() {
    super.setupListeners();

    globalWindow.onkeydown = this.onKeydown.bind(this);
    // A story that navigates its own landmarks with React Aria stops F6 from reaching onKeydown
    // for as long as it has a landmark to go to. React Aria asks before wrapping around at the end
    // of those; declining leaves the key unhandled, so it reaches onKeydown and moves on to the
    // manager's landmarks instead. React Native has no addEventListener on its global.
    globalWindow.addEventListener?.('react-aria-landmark-navigation', (event) => {
      if (isEmbedded()) {
        event.preventDefault();
      }
    });
    const { onContentFrozen } = setupContentResizeBroadcast({
      getViewport: () => {
        const render = this.currentRender;
        if (!render || !isStoryRender(render)) {
          return undefined;
        }

        return getEmbedResizeViewport(this.storyStoreValue, render, {
          width: globalWindow.innerWidth,
          height: globalWindow.innerHeight,
        });
      },
    });
    setupStoryFreezer(this.channel, { onFrozen: onContentFrozen });

    this.channel.on(SET_CURRENT_STORY, this.onSetCurrentStory.bind(this));
    this.channel.on(UPDATE_QUERY_PARAMS, this.onUpdateQueryParams.bind(this));
    this.channel.on(PRELOAD_ENTRIES, this.onPreloadStories.bind(this));
    this.channel.on(NAVIGATE_URL, this.onNavigateUrl.bind(this));
  }

  // The manager emits NAVIGATE_URL for in-page (`#hash`) navigation, e.g. when a docs heading is
  // selected in search while its page is already rendered. Nothing re-renders in that case, so the
  // view scrolls to the anchor explicitly.
  onNavigateUrl(url: string) {
    if (url.startsWith('#')) {
      this.view.scrollToAnchor?.(url);
    }
  }

  async setInitialGlobals() {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'setInitialGlobals' });
    }

    const { globals } = this.selectionStore.selectionSpecifier || {};
    if (globals) {
      this.storyStoreValue.userGlobals.updateFromPersisted(globals);
    }
    this.emitGlobals();
  }

  // If initialization gets as far as the story index, this function runs.
  async initializeWithStoryIndex(storyIndex: StoryIndex): Promise<void> {
    await super.initializeWithStoryIndex(storyIndex);

    return this.selectSpecifiedStory();
  }

  // Use the selection specifier to choose a story, then render it
  async selectSpecifiedStory() {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({
        methodName: 'selectSpecifiedStory',
      });
    }

    // If the story has been selected during initialization - if `SET_CURRENT_STORY` is
    // emitted while we are loading the preview, we don't need to do any selection now.

    // If the story has been selected during initialization - if `SET_CURRENT_STORY` is
    // emitted while we are loading the preview, we don't need to do any selection now.
    if (this.selectionStore.selection) {
      await this.renderSelection();
      return;
    }

    if (!this.selectionStore.selectionSpecifier) {
      this.renderMissingStory();
      return;
    }

    const { storySpecifier, args } = this.selectionStore.selectionSpecifier;
    const entry = this.storyStoreValue.storyIndex.entryFromSpecifier(storySpecifier);

    if (!entry) {
      if (storySpecifier === '*') {
        this.renderStoryLoadingException(storySpecifier, new EmptyIndexError());
      } else {
        this.renderStoryLoadingException(
          storySpecifier,
          new NoStoryMatchError({ storySpecifier: storySpecifier.toString() })
        );
      }

      return;
    }

    const { id: storyId, type: viewMode } = entry;
    this.selectionStore.setSelection({ storyId, viewMode });

    this.channel.emit(STORY_SPECIFIED, this.selectionStore.selection);
    this.channel.emit(CURRENT_STORY_WAS_SET, this.selectionStore.selection);

    await this.renderSelection({ persistedArgs: args });
  }

  // EVENT HANDLERS

  // This happens when a config file gets reloaded
  async onGetProjectAnnotationsChanged({
    getProjectAnnotations,
  }: {
    getProjectAnnotations: () => MaybePromise<ProjectAnnotations<TRenderer>>;
  }) {
    await super.onGetProjectAnnotationsChanged({ getProjectAnnotations });

    if (this.selectionStore.selection) {
      this.renderSelection();
    }
  }

  // This happens when a glob gets HMR-ed
  async onStoriesChanged({
    importFn,
    storyIndex,
  }: {
    importFn?: ModuleImportFn;
    storyIndex?: StoryIndex;
  }) {
    await super.onStoriesChanged({ importFn, storyIndex });

    if (this.selectionStore.selection) {
      await this.renderSelection();
    } else {
      // Our selection has never applied before, but maybe it does now, let's try!
      await this.selectSpecifiedStory();
    }
  }

  onKeydown(event: KeyboardEvent) {
    if (this.storyRenders.find((r) => r.disableKeyListeners)) {
      return;
    }

    // F6 and Shift+F6 navigate the manager's landmarks, and they are forwarded even from
    // text inputs. If the preview is not embedded in a manager, we let the browser handle F6.
    const isLandmarkNavigation = event.key === 'F6' && isEmbedded();
    if (isLandmarkNavigation) {
      event.preventDefault();
    }

    // For all other keys, we only forward them to the manager when focus is not in an input.
    if (!isLandmarkNavigation && focusInInput(event)) {
      return;
    }

    if (shouldIgnoreEscape(event)) {
      return;
    }

    // We forward to the manager for interception by the shortcut handler.
    const { altKey, ctrlKey, metaKey, shiftKey, key, code, keyCode } = event;
    this.channel.emit(PREVIEW_KEYDOWN, {
      event: { altKey, ctrlKey, metaKey, shiftKey, key, code, keyCode },
    });
  }

  async onSetCurrentStory(selection: { storyId: StoryId; viewMode?: ViewMode }) {
    /**
     * At the end of the initialization promise we will read the current story from the selection
     * store, so make sure we've updated it with the new selection or we'll lose track of it at the
     * end of init.
     */
    this.selectionStore.setSelection({ viewMode: 'story', ...selection });

    await this.storeInitializationPromise;

    this.channel.emit(CURRENT_STORY_WAS_SET, this.selectionStore.selection);
    this.renderSelection();
  }

  onUpdateQueryParams(queryParams: any) {
    this.selectionStore.setQueryParams(queryParams);
  }

  async onUpdateGlobals({ globals }: { globals: Globals }) {
    const currentStory =
      (this.currentRender instanceof StoryRender && this.currentRender.story) || undefined;
    await super.onUpdateGlobals({ globals, currentStory });
    if (
      this.currentRender instanceof MdxDocsRender ||
      this.currentRender instanceof CsfDocsRender
    ) {
      await this.currentRender.rerender?.();
    }
  }

  async onUpdateArgs({ storyId, updatedArgs }: { storyId: StoryId; updatedArgs: Args }) {
    super.onUpdateArgs({ storyId, updatedArgs });
  }

  async onPreloadStories(request: PreloadEntriesPayload) {
    this.pendingPreloads.set(request.source, request);
    this.preloadsDrained ??= this.drainPreloads();
    await this.preloadsDrained;
  }

  // Sidebar hovers request preloads faster than a dev server compiles them, so batches run one at
  // a time and a request received while a batch runs replaces the one its source has waiting.
  // Sibling preloads are a guess, so they wait until no other source has a request waiting.
  private async drainPreloads() {
    await this.storeInitializationPromise;
    while (this.pendingPreloads.size > 0) {
      const request = this.takePreload();
      // One unknown id from a ref's fallback iframe must not fail the batch.
      await Promise.allSettled(request.ids.map((id) => this.storyStoreValue?.loadEntry(id)));
    }
    this.preloadsDrained = null;
  }

  private takePreload() {
    const waiting = [...this.pendingPreloads];
    const [source, request] = waiting.find(([key]) => key !== 'sibling') ?? waiting[0] ?? [];
    this.pendingPreloads.delete(source);
    return request;
  }

  // RENDERING

  // We can either have:
  // - a story selected in "story" viewMode,
  //     in which case we render it to the root element, OR
  // - a story selected in "docs" viewMode,
  //     in which case we render the docsPage for that story
  protected async renderSelection({ persistedArgs }: { persistedArgs?: Args } = {}) {
    const { renderToCanvas } = this;

    if (!this.storyStoreValue || !renderToCanvas) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'renderSelection' });
    }

    const { selection } = this.selectionStore;

    if (!selection) {
      throw new Error('Cannot call renderSelection as no selection was made');
    }

    const { storyId } = selection;
    let entry;
    try {
      entry = await this.storyStoreValue.storyIdToEntry(storyId);
    } catch (err) {
      const { currentRender } = this;
      await this.teardownBeforeError(currentRender);
      if (this.currentRender !== currentRender) {
        return;
      }
      this.renderStoryLoadingException(storyId, err as Error);
      return;
    }

    // Compare against the page, not against a selection that a newer one replaced before it mounted.
    const { shownRender } = this;
    const storyIdChanged = (shownRender?.id ?? this.currentSelection?.storyId) !== storyId;
    const viewModeChanged = (shownRender?.type ?? this.currentRender?.type) !== entry.type;

    // Show a spinner while we load the next story, but only when actually changing story or
    // view mode. On a same-story re-render (e.g. after an HMR update) the previous content
    // must stay visible until the new render commits: the preparing mode hides every element
    // on the page, which collapses the document and clamps the scroll position to 0 (#22057).
    if (storyIdChanged || viewModeChanged) {
      if (entry.type === 'story') {
        this.view.showPreparingStory({ immediate: viewModeChanged });
      } else {
        this.view.showPreparingDocs({ immediate: viewModeChanged });
      }
    }

    // If the last render is still preparing, let's drop it right now. Either
    //   (a) it is a different story, which means we would drop it later, OR
    //   (b) it is the *same* story, in which case we will resolve our own .prepare() at the
    //       same moment anyway, and we should just "take over" the rendering.
    // (We can't tell which it is yet, because it is possible that an HMR is going on and
    //  even though the storyId is the same, the story itself is not).
    if (this.currentRender?.isPreparing()) {
      await this.teardownRender(this.currentRender);
    }

    let render: PossibleRender<TRenderer>;
    if (entry.type === 'story') {
      render = new StoryRender<TRenderer>(
        this.channel,
        this.storyStoreValue,
        renderToCanvas,
        this.mainStoryCallbacks(storyId),
        storyId,
        'story',
        { autoplay: shouldAutoplay({ search: globalWindow.location?.search ?? '' }) }
      );
    } else if (isMdxEntry(entry)) {
      render = new MdxDocsRender<TRenderer>(
        this.channel,
        this.storyStoreValue,
        entry,
        this.mainStoryCallbacks(storyId)
      );
    } else {
      render = new CsfDocsRender<TRenderer>(
        this.channel,
        this.storyStoreValue,
        entry,
        this.mainStoryCallbacks(storyId)
      );
    }

    // We need to store this right away, so if the story changes during
    // the async `.prepare()` below, we can (potentially) cancel it
    const lastSelection = this.currentSelection;
    this.currentSelection = selection;

    const lastRender = this.currentRender;
    this.currentRender = render;
    const isSuperseded = () => this.currentRender !== render || render.torndown;

    try {
      await render.prepare();
    } catch (err) {
      if (isSuperseded()) {
        return;
      }
      await this.teardownBeforeError(lastRender);
      if (isSuperseded()) {
        return;
      }
      this.shownRender = undefined;
      this.renderStoryLoadingException(storyId, err as Error);
      return;
    }

    const implementationChanged = !storyIdChanged && lastRender && !render.isEqual(lastRender);

    if (persistedArgs && isStoryRender(render)) {
      invariant(!!render.story);
      if (this.shouldLoadDocgenForPersistedArgs(render.story, persistedArgs)) {
        await this.loadDocgenForPersistedArgs(render.story);
        if (isSuperseded()) {
          if (!render.torndown) await this.teardownRender(render);
          return;
        }
      }
      this.storyStoreValue.args.updateFromPersisted(render.story, persistedArgs);
    }

    // Don't re-render the story if nothing has changed to justify it
    if (
      lastRender &&
      !lastRender.torndown &&
      !storyIdChanged &&
      !implementationChanged &&
      !viewModeChanged
    ) {
      this.currentRender = lastRender;
      this.channel.emit(STORY_UNCHANGED, storyId);
      this.view.showMain();
      return;
    }

    // Wait for the previous render to leave the page. NOTE: this will wait to ensure anything async
    // is properly aborted, which (in some cases) can lead to the whole screen being refreshed.
    if (lastRender) {
      await this.teardownRender(lastRender, {
        viewModeChanged,
        // On a same-story re-render, the previous DOM stays mounted until the new render
        // replaces it in place, so the document never collapses and scroll is preserved.
        keepRenderedDom: !storyIdChanged && !viewModeChanged,
      }).catch((error) => logger.error(error));
    }

    const { mountedRender } = this;
    if (mountedRender && mountedRender !== lastRender) {
      await this.teardownRender(mountedRender, {
        viewModeChanged: mountedRender.type !== render.type,
        keepRenderedDom: mountedRender.id === render.id,
      }).catch((error) => logger.error(error));
    }

    // A newer selection can take over while the previous render tears down.
    if (isSuperseded()) {
      if (!render.torndown) await this.teardownRender(render);
      return;
    }

    // If we are rendering something new (as opposed to re-rendering the same or first story), emit
    if (lastSelection && (storyIdChanged || viewModeChanged)) {
      this.channel.emit(STORY_CHANGED, storyId);
    }

    if (isStoryRender(render)) {
      invariant(!!render.story);
      const {
        parameters,
        initialArgs,
        argTypes,
        unmappedArgs,
        initialGlobals,
        userGlobals,
        storyGlobals,
        globals,
      } = this.storyStoreValue.getStoryContext(render.story);

      this.channel.emit(STORY_PREPARED, {
        id: storyId,
        parameters,
        initialArgs,
        argTypes,
        args: unmappedArgs,
      });
      // We need to update globals whenever we go in or out of an overridden story.
      // As an optimization we could check if that's the case, but it seems complex and error-prone
      this.channel.emit(GLOBALS_UPDATED, { userGlobals, storyGlobals, globals, initialGlobals });
    } else {
      // Default to the project parameters for MDX docs
      let { parameters } = this.storyStoreValue.projectAnnotations;

      // We need to update globals whenever we go in or out of an overridden story.
      // As an optimization we could check if that's the case, but it seems complex and error-prone
      const { initialGlobals, globals } = this.storyStoreValue.userGlobals;
      this.channel.emit(GLOBALS_UPDATED, {
        globals,
        initialGlobals,
        storyGlobals: {},
        userGlobals: globals,
      });

      if (isCsfDocsRender(render) || render.entry.tags?.includes(Tag.ATTACHED_MDX)) {
        if (!render.csfFiles) {
          throw new MdxFileWithNoCsfReferencesError({ storyId });
        }
        ({ parameters } = this.storyStoreValue.preparedMetaFromCSFFile({
          csfFile: render.csfFiles[0],
        }));
      }

      this.channel.emit(DOCS_PREPARED, {
        id: storyId,
        parameters,
      });
    }

    this.mountedRender = render;
    this.shownRender = render;
    if (isStoryRender(render)) {
      invariant(!!render.story);
      this.storyRenders.push(render as StoryRender<TRenderer>);
      render.renderToElement(
        this.view.prepareForStory(render.story, {
          scrollReset: storyIdChanged || viewModeChanged,
        })
      );
    } else {
      render.renderToElement(
        this.view.prepareForDocs({ scrollReset: storyIdChanged || viewModeChanged }),
        // This argument is used for docs, which is currently only compatible with HTMLElements
        this.renderStoryToElement.bind(this) as any
      );
    }
  }

  async teardownRender(
    render: PossibleRender<TRenderer>,
    {
      viewModeChanged = false,
      keepRenderedDom = false,
    }: { viewModeChanged?: boolean; keepRenderedDom?: boolean } = {}
  ) {
    this.storyRenders = this.storyRenders.filter((r) => r !== render);
    await render?.teardown?.({ viewModeChanged, keepRenderedDom });
  }

  private async teardownBeforeError(render?: PossibleRender<TRenderer>) {
    if (render && render !== this.mountedRender) {
      await this.teardownRender(render);
    }
    if (this.mountedRender) {
      await this.teardownRender(this.mountedRender).catch((error) => logger.error(error));
    }
  }

  // UTILITIES
  mainStoryCallbacks(storyId: StoryId) {
    return {
      showStoryDuringRender: () => this.view.showStoryDuringRender(),
      showMain: () => this.view.showMain(),
      showError: (err: { title: string; description: string }) => this.renderError(storyId, err),
      showException: (err: Error) => this.renderException(storyId, err),
    };
  }

  renderPreviewEntryError(reason: string, err: Error) {
    super.renderPreviewEntryError(reason, err);
    this.view.showErrorDisplay(err);
  }

  renderMissingStory() {
    this.view.showNoPreview();
    this.channel.emit(STORY_MISSING);
  }

  renderStoryLoadingException(storySpecifier: StorySpecifier, err: Error) {
    // logger.error(`Unable to load story '${storySpecifier}':`);
    logger.error(err);
    this.view.showErrorDisplay(err);
    this.channel.emit(STORY_MISSING, storySpecifier);
  }

  // renderException is used if we fail to render the story and it is uncaught by the app layer
  renderException(storyId: StoryId, error: Error) {
    const { name = 'Error', message = String(error), stack } = error;
    const renderId = this.currentRender?.renderId;
    this.channel.emit(STORY_THREW_EXCEPTION, { name, message, stack });
    this.channel.emit(STORY_RENDER_PHASE_CHANGED, { newPhase: 'errored', renderId, storyId });

    this.view.showErrorDisplay(error);
    logger.error(`Error rendering story '${storyId}':`);
    logger.error(error);
  }

  // renderError is used by the various app layers to inform the user they have done something
  // wrong -- for instance returned the wrong thing from a story
  renderError(storyId: StoryId, { title, description }: { title: string; description: string }) {
    const renderId = this.currentRender?.renderId;
    this.channel.emit(STORY_ERRORED, { title, description });
    this.channel.emit(STORY_RENDER_PHASE_CHANGED, { newPhase: 'errored', renderId, storyId });

    this.view.showErrorDisplay({ message: title, stack: description });
    logger.error(`Error rendering story ${title}: ${description}`);
  }

  private shouldLoadDocgenForPersistedArgs(
    story: PreparedStory<TRenderer>,
    persistedArgs: Args
  ): boolean {
    if (!globalThis.FEATURES?.docgenServer || !story.componentId) {
      return false;
    }

    const knownArgTypes = argTypesForValidation(story);
    return Object.keys(persistedArgs).some((key) => !(key in knownArgTypes));
  }

  private async loadDocgenForPersistedArgs(story: PreparedStory<TRenderer>): Promise<void> {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const docgenService = getService('core/docgen', { internal: true });
      if (docgenService.queries.docgen.get({ id: story.componentId })) {
        return;
      }

      await Promise.race([
        docgenService.queries.docgen.loaded({ id: story.componentId }),
        new Promise<void>((resolve) => {
          timeoutId = setTimeout(() => {
            logger.debug(`Timed out waiting for server docgen argTypes for '${story.componentId}'`);
            resolve();
          }, DOCGEN_PERSISTED_ARGS_TIMEOUT_MS);
        }),
      ]);
    } catch (err) {
      logger.debug('Failed to load server docgen argTypes for persisted args', err);
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  }
}
