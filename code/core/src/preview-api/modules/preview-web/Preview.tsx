import type { Channel } from 'storybook/internal/channels';
import { deprecate, logger } from 'storybook/internal/client-logger';
import {
  ARGTYPES_INFO_REQUEST,
  ARGTYPES_INFO_RESPONSE,
  type ArgTypesRequestPayload,
  type ArgTypesResponsePayload,
  CONFIG_ERROR,
  FORCE_REMOUNT,
  FORCE_RE_RENDER,
  GLOBALS_UPDATED,
  PREVIEW_INITIALIZED,
  RESET_STORY_ARGS,
  type RequestData,
  type ResponseData,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_CODE_DOES_NOT_COMPILE,
  STORY_CODE_UPDATED,
  STORY_HOT_UPDATED,
  STORY_INDEX_INVALIDATED,
  type StoryCodePayload,
  type StoryCodeState,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import type { CleanupCallback } from 'storybook/internal/csf';
import {
  CalledPreviewMethodBeforeInitializationError,
  MissingRenderToCanvasError,
  StoryIndexFetchError,
  StoryStoreAccessedBeforeInitializationError,
} from 'storybook/internal/preview-errors';
import type {
  Args,
  ArgsStoryFn,
  Globals,
  GlobalsUpdatedPayload,
  ModuleImportFn,
  PreparedStory,
  ProjectAnnotations,
  RenderContextCallbacks,
  RenderToCanvas,
  Renderer,
  SetGlobalsPayload,
  StoryId,
  StoryIndex,
  StoryRenderOptions,
} from 'storybook/internal/types';

import { StoryStore, composeProjectAnnotationsWithCore } from '../../store.ts';
import { addons } from '../addons/index.ts';
import type { CsfDocsRender } from './render/CsfDocsRender.ts';
import type { MdxDocsRender } from './render/MdxDocsRender.ts';
import { StoryRender } from './render/StoryRender.ts';
import { getCodeDialect } from '../../../code-element/dialect.ts';
import { storyCodeReadOnly } from './storyCode.ts';

const STORY_INDEX_PATH = './index.json';

// Read once when the preview runtime loads, before user code such as `.storybook/preview.ts`
// runs, so a fetch mock in user code can't intercept Storybook's own story index request.
const { fetch } = globalThis;

export type MaybePromise<T> = Promise<T> | T;

// The code last typed for a story, and the prepared story it was typed for.
type StoryCode<TRenderer extends Renderer> = {
  story: PreparedStory<TRenderer>;
  code: string;
  error?: { message: string };
  // What drew the story before the render of typed code that draws it now; `undefined` is its
  // file's.
  renderBefore?: ArgsStoryFn<TRenderer>;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class Preview<TRenderer extends Renderer> {
  protected storyStoreValue?: StoryStore<TRenderer>;

  renderToCanvas?: RenderToCanvas<TRenderer>;

  storyRenders: StoryRender<TRenderer>[] = [];

  previewEntryError?: Error;

  // While we wait for the index to load (note it may error for a while), we need to store the
  // project annotations. Once the index loads, it is stored on the store and this will get unset.
  private projectAnnotationsBeforeInitialization?: ProjectAnnotations<TRenderer>;

  private beforeAllCleanup?: CleanupCallback | void;

  private storyCodes = new Map<StoryId, StoryCode<TRenderer>>();

  private storyCodeBlockedByCsp = false;

  protected storeInitializationPromise: Promise<void>;

  protected resolveStoreInitializationPromise!: () => void;

  protected rejectStoreInitializationPromise!: (err: Error) => void;

  constructor(
    public importFn: ModuleImportFn,

    public getProjectAnnotations: () => MaybePromise<ProjectAnnotations<TRenderer>>,

    protected channel: Channel = addons.getChannel(),

    shouldInitialize = true
  ) {
    this.storeInitializationPromise = new Promise((resolve, reject) => {
      this.resolveStoreInitializationPromise = resolve;
      this.rejectStoreInitializationPromise = reject;
    });

    // Cannot await this in constructor, but if you want to await it, use `ready()`

    // Cannot await this in constructor, but if you want to await it, use `ready()`
    if (shouldInitialize) {
      this.initialize();
    }
  }

  // Create a proxy object for `__STORYBOOK_STORY_STORE__` and `__STORYBOOK_PREVIEW__.storyStore`
  // That proxies through to the store once ready, and errors beforehand. This means we can set
  // `__STORYBOOK_STORY_STORE__ = __STORYBOOK_PREVIEW__.storyStore` without having to wait, and
  // similarly integrators can access the `storyStore` on the preview at any time, although
  // it is considered deprecated and we will no longer allow access in 9.0
  get storyStore() {
    return new Proxy(
      {},
      {
        get: (_, method) => {
          if (this.storyStoreValue) {
            deprecate('Accessing the Story Store is deprecated and will be removed in 9.0');
            return this.storyStoreValue[method as keyof StoryStore<TRenderer>];
          }

          throw new StoryStoreAccessedBeforeInitializationError();
        },
      }
    ) as StoryStore<TRenderer>;
  }

  // INITIALIZATION
  protected async initialize() {
    this.setupListeners();

    try {
      const projectAnnotations = await this.getProjectAnnotationsOrRenderError();
      await this.runBeforeAllHook(projectAnnotations);
      await this.initializeWithProjectAnnotations(projectAnnotations);
      // eslint-disable-next-line compat/compat
      const userAgent = globalThis?.navigator?.userAgent;
      await this.channel.emit(PREVIEW_INITIALIZED, { userAgent });
    } catch (err) {
      this.rejectStoreInitializationPromise(err as Error);
    }
  }

  ready() {
    return this.storeInitializationPromise;
  }

  setupListeners() {
    this.channel.on(STORY_INDEX_INVALIDATED, this.onStoryIndexChanged.bind(this));
    this.channel.on(UPDATE_GLOBALS, this.onUpdateGlobals.bind(this));
    this.channel.on(UPDATE_STORY_ARGS, this.onUpdateArgs.bind(this));
    this.channel.on(ARGTYPES_INFO_REQUEST, this.onRequestArgTypesInfo.bind(this));
    this.channel.on(RESET_STORY_ARGS, this.onResetArgs.bind(this));
    this.channel.on(FORCE_RE_RENDER, this.onForceReRender.bind(this));
    this.channel.on(FORCE_REMOUNT, this.onForceRemount.bind(this));
    this.channel.on(STORY_HOT_UPDATED, this.onStoryHotUpdated.bind(this));
  }

  async getProjectAnnotationsOrRenderError(): Promise<ProjectAnnotations<TRenderer>> {
    try {
      // Compose the core annotations in here (the same way the store and portable stories do) so the
      // `beforeAll` hooks they contribute — e.g. registering the `core/docgen` and `core/story-docs`
      // services in the preview — run at init. Plain (CSF1-3) previews don't fold core annotations
      // into `getProjectAnnotations()`, and core annotations would otherwise only be prepended later,
      // inside the store, which is too late for the `beforeAll` we run below.
      const projectAnnotations = composeProjectAnnotationsWithCore<TRenderer>([
        await this.getProjectAnnotations(),
      ]);

      this.renderToCanvas = projectAnnotations.renderToCanvas;

      if (!this.renderToCanvas) {
        throw new MissingRenderToCanvasError();
      }

      return projectAnnotations;
    } catch (err) {
      // This is an error extracting the projectAnnotations (i.e. evaluating the previewEntries) and
      // needs to be show to the user as a simple error
      this.renderPreviewEntryError('Error reading preview.js:', err as Error);
      throw err;
    }
  }

  // If initialization gets as far as project annotations, this function runs.
  async initializeWithProjectAnnotations(projectAnnotations: ProjectAnnotations<TRenderer>) {
    this.projectAnnotationsBeforeInitialization = projectAnnotations;
    try {
      const storyIndex = await this.getStoryIndexFromServer();
      return this.initializeWithStoryIndex(storyIndex);
    } catch (err) {
      this.renderPreviewEntryError('Error loading story index:', err as Error);
      throw err;
    }
  }

  async runBeforeAllHook(projectAnnotations: ProjectAnnotations<TRenderer>) {
    try {
      await this.beforeAllCleanup?.();
      this.beforeAllCleanup = await projectAnnotations.beforeAll?.();
    } catch (err) {
      this.renderPreviewEntryError('Error in beforeAll hook:', err as Error);
      throw err;
    }
  }

  async getStoryIndexFromServer() {
    const result = await fetch(STORY_INDEX_PATH);
    if (result.status === 200) {
      return result.json() as any as StoryIndex;
    }

    throw new StoryIndexFetchError({ text: await result.text() });
  }

  // If initialization gets as far as the story index, this function runs.
  protected initializeWithStoryIndex(storyIndex: StoryIndex): void {
    if (!this.projectAnnotationsBeforeInitialization) {
      // This is a protected method and so shouldn't be called out of order by users
      throw new Error('Cannot call initializeWithStoryIndex until project annotations resolve');
    }

    this.storyStoreValue = new StoryStore(
      storyIndex,
      this.importFn,
      this.projectAnnotationsBeforeInitialization
    );
    delete this.projectAnnotationsBeforeInitialization; // to avoid confusion

    this.setInitialGlobals();

    this.resolveStoreInitializationPromise();
  }

  async setInitialGlobals() {
    this.emitGlobals();
  }

  emitGlobals() {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'emitGlobals' });
    }

    const payload: SetGlobalsPayload = {
      globals: this.storyStoreValue.userGlobals.get() || {},
      globalTypes: this.storyStoreValue.projectAnnotations.globalTypes || {},
    };
    this.channel.emit(SET_GLOBALS, payload);
  }

  // EVENT HANDLERS

  // This happens when a config file gets reloaded
  async onGetProjectAnnotationsChanged({
    getProjectAnnotations,
  }: {
    getProjectAnnotations: () => MaybePromise<ProjectAnnotations<TRenderer>>;
  }) {
    delete this.previewEntryError;
    this.getProjectAnnotations = getProjectAnnotations;

    const projectAnnotations = await this.getProjectAnnotationsOrRenderError();
    await this.runBeforeAllHook(projectAnnotations);

    if (!this.storyStoreValue) {
      await this.initializeWithProjectAnnotations(projectAnnotations);
      return;
    }

    this.storyStoreValue.setProjectAnnotations(projectAnnotations);
    this.emitGlobals();
    await this.dropStaleStoryCodes();
  }

  async onStoryIndexChanged() {
    delete this.previewEntryError;

    // We haven't successfully set project annotations yet,
    // we need to do that before we can do anything else.
    if (!this.storyStoreValue && !this.projectAnnotationsBeforeInitialization) {
      return;
    }

    try {
      const storyIndex = await this.getStoryIndexFromServer();

      // We've been waiting for the index to resolve, now it has, so we can continue
      if (this.projectAnnotationsBeforeInitialization) {
        this.initializeWithStoryIndex(storyIndex);
        return;
      }

      // Update the store with the new stories.
      await this.onStoriesChanged({ storyIndex });
    } catch (err) {
      this.renderPreviewEntryError('Error loading story index:', err as Error);
      throw err;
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
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'onStoriesChanged' });
    }
    await this.storyStoreValue.onStoriesChanged({ importFn, storyIndex });
    await this.dropStaleStoryCodes();
  }

  async onUpdateGlobals({
    globals: updatedGlobals,
    currentStory,
  }: {
    globals: Globals;
    currentStory?: PreparedStory<TRenderer>;
  }) {
    if (!this.storyStoreValue) {
      await this.storeInitializationPromise;
    }
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'onUpdateGlobals' });
    }

    this.storyStoreValue.userGlobals.update(updatedGlobals);

    if (currentStory) {
      const { initialGlobals, storyGlobals, userGlobals, globals } =
        this.storyStoreValue.getStoryContext(currentStory);
      this.channel.emit(GLOBALS_UPDATED, {
        initialGlobals,
        userGlobals,
        storyGlobals,
        globals,
      } satisfies GlobalsUpdatedPayload);
    } else {
      // If there is no known selected story (e.g. if we are in docs mode), the userGlobals
      // are not overridden.
      const { initialGlobals, globals } = this.storyStoreValue.userGlobals;
      this.channel.emit(GLOBALS_UPDATED, {
        initialGlobals,
        userGlobals: globals,
        storyGlobals: {},
        globals,
      } satisfies GlobalsUpdatedPayload);
    }

    await Promise.all(this.storyRenders.map((r) => r.rerender()));
  }

  async onUpdateArgs({ storyId, updatedArgs }: { storyId: StoryId; updatedArgs: Args }) {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'onUpdateArgs' });
    }
    this.storyStoreValue.args.update(storyId, updatedArgs);

    await Promise.all(
      this.storyRenders
        .filter((r) => r.id === storyId && !r.renderOptions.forceInitialArgs)
        .map((r) =>
          // We only run the play function, with in a force remount.
          // But when mount is destructured, the rendering happens inside of the play function.
          r.story && r.story.usesMount ? r.remount() : r.rerender()
        )
    );

    this.channel.emit(STORY_ARGS_UPDATED, {
      storyId,
      args: this.storyStoreValue.args.get(storyId),
    });
  }

  async onRequestArgTypesInfo({ id, payload }: RequestData<ArgTypesRequestPayload>) {
    try {
      await this.storeInitializationPromise;
      const story = await this.storyStoreValue?.loadStory(payload);
      this.channel.emit(ARGTYPES_INFO_RESPONSE, {
        id,
        success: true,
        payload: { argTypes: story?.argTypes || {} },
        error: null,
      } satisfies ResponseData<ArgTypesResponsePayload>);
    } catch (e: any) {
      this.channel.emit(ARGTYPES_INFO_RESPONSE, {
        id,
        success: false,
        error: e?.message,
      } satisfies ResponseData<ArgTypesResponsePayload>);
    }
  }

  async onResetArgs({ storyId, argNames }: { storyId: string; argNames?: string[] }) {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'onResetArgs' });
    }

    // NOTE: we have to be careful here and avoid await-ing when updating a rendered's args.
    // That's because below in `renderStoryToElement` we have also bound to this event and will
    // render the story in the same tick.
    // However, we can do that safely as the current story is available in `this.storyRenders`
    const render = this.storyRenders.find((r) => r.id === storyId);
    const story = render?.story || (await this.storyStoreValue.loadStory({ storyId }));

    const argNamesToReset = argNames || [
      ...new Set([
        ...Object.keys(story.initialArgs),
        ...Object.keys(this.storyStoreValue.args.get(storyId)),
      ]),
    ];

    const updatedArgs = argNamesToReset.reduce((acc, argName) => {
      acc[argName] = story.initialArgs[argName];
      return acc;
    }, {} as Partial<Args>);

    await this.onUpdateArgs({ storyId, updatedArgs });
  }

  // ForceReRender does not include a story id, so we simply must
  // re-render all stories in case they are relevant
  async onForceReRender() {
    await Promise.all(this.storyRenders.map((r) => r.rerender()));
  }

  async onForceRemount({ storyId }: { storyId: StoryId }) {
    await Promise.all(this.storyRenders.filter((r) => r.id === storyId).map((r) => r.remount()));
  }

  async onStoryHotUpdated() {
    await Promise.all(this.storyRenders.map((r) => r.cancelPlayFunction()));
  }

  // Whether this preview shows a docs page, which draws a story inline or in an iframe of its own.
  protected get showsDocs() {
    return false;
  }

  // Nothing for a story this preview does not have, such as one of a composed Storybook.
  private async loadStoryForCode(storyId: StoryId) {
    await this.storeInitializationPromise;
    const store = this.storyStoreValue!;
    let csfFile, story;
    try {
      csfFile = await store.loadCSFFileByStoryId(storyId);
      story = store.storyFromCSFFile({ storyId, csfFile });
    } catch {
      return undefined;
    }
    const { renderFromCode } = csfFile.projectAnnotations ?? store.projectAnnotations;
    const readOnly = storyCodeReadOnly({
      story,
      csfFile,
      renderFromCode,
      onDocsPage: this.showsDocs,
      blockedByCsp: this.storyCodeBlockedByCsp,
    });
    // A story without a render of its own is drawn by the project's, which takes its args too.
    const { render } = csfFile.projectAnnotations ?? store.projectAnnotations;
    const drawnWithArgs =
      !!getCodeDialect()?.drawnByRender &&
      story.originalStoryFn !== render &&
      !!story.parameters.__isArgsStory;
    return { store, csfFile, story, renderFromCode, readOnly, drawnWithArgs };
  }

  /**
   * The code last typed for a story, why it does not draw the story, and whether the story's code
   * cannot be edited. Nothing for a story this preview does not have. A story whose code cannot be
   * edited here is drawn as its file has it, also when code was typed for it elsewhere in this tab.
   */
  async storyCode({ storyId }: StoryCodePayload): Promise<StoryCodeState | undefined> {
    const loaded = await this.loadStoryForCode(storyId);
    const typed = this.storyCodes.get(storyId);
    return (
      loaded && {
        storyId,
        ...(!loaded.readOnly &&
          typed?.story === loaded.story && { code: typed.code, error: typed.error }),
        ...(loaded.readOnly && { readOnly: true as const }),
        ...(loaded.drawnWithArgs && { drawnWithArgs: true as const }),
      }
    );
  }

  /** The names a story's file hands out, which is all of the file that typed code can name. */
  async storyCodeNames({ storyId }: StoryCodePayload): Promise<string[]> {
    const loaded = await this.loadStoryForCode(storyId);
    return Object.keys(loaded?.csfFile.moduleScope?.() ?? {});
  }

  // Only that it changed: typed code is not for whoever hears the channel.
  private emitStoryCodeUpdated(storyId: StoryId) {
    this.channel.emit(STORY_CODE_UPDATED, { storyId } satisfies StoryCodePayload);
  }

  private async rerenderStory(storyId: StoryId) {
    await Promise.all(this.storyRenders.filter((r) => r.id === storyId).map((r) => r.rerender()));
  }

  /**
   * Draws a story from the code typed for it, wherever this preview draws that story. Typed code
   * runs in this page with the power of a story file, so this is called, on this page's origin,
   * and never reached by an event.
   *
   * `STORY_CODE_UPDATED` is emitted once the code compiled. Code that does not compile, or that
   * throws when it is drawn, is kept with its `error`, and the story is drawn as it was before
   * that code.
   */
  async updateStoryCode({ storyId, code }: StoryCodePayload & { code: string }): Promise<void> {
    const loaded = await this.loadStoryForCode(storyId);
    if (!loaded) {
      return;
    }
    const { store, csfFile, story, renderFromCode, readOnly } = loaded;
    if (readOnly || !renderFromCode || !csfFile.moduleScope) {
      return this.emitStoryCodeUpdated(storyId);
    }

    const before = this.storyCodes.get(storyId);
    const typed: StoryCode<TRenderer> = {
      story,
      code,
      renderBefore: before?.story === story ? before.renderBefore : undefined,
    };
    this.storyCodes.set(storyId, typed);
    const isLastTyped = () => this.storyCodes.get(storyId) === typed;

    let render: ArgsStoryFn<TRenderer> | undefined;
    const onError = (error: unknown, said = `This does not render: ${messageOf(error)}`) => {
      const lastTyped = this.storyCodes.get(storyId);
      if (render && store.getRenderFromCode(story) === render) {
        store.setRenderFromCode(story, lastTyped?.renderBefore);
        delete lastTyped?.renderBefore;
        this.rerenderStory(storyId);
      } else if (render && lastTyped?.renderBefore === render) {
        // Code typed while this was drawn would go back to it.
        lastTyped.renderBefore = typed.renderBefore;
      }
      if (isLastTyped() && !typed.error) {
        typed.error = { message: said };
        this.emitStoryCodeUpdated(storyId);
      }
    };

    try {
      render = await renderFromCode(code, {
        scope: csfFile.moduleScope(),
        render: story.originalStoryFn,
        onError,
      });
    } catch (error) {
      if (error instanceof SyntaxError) {
        // A renderer that knows the line says it; else the editor of the code finds it. Not `line`,
        // which Safari gives every error: the line of the script that made it.
        const { codeLine } = error as SyntaxError & { codeLine?: number };
        return onError(
          error,
          codeLine && code.includes('\n')
            ? `This does not compile: see line ${codeLine}.`
            : STORY_CODE_DOES_NOT_COMPILE
        );
      }
      if (!(error instanceof EvalError)) {
        return onError(error);
      }
      this.storyCodeBlockedByCsp = true;
      this.storyCodes.delete(storyId);
      return this.emitStoryCodeUpdated(storyId);
    }
    if (!isLastTyped()) {
      return;
    }
    typed.renderBefore = store.getRenderFromCode(story);
    store.setRenderFromCode(story, render);
    // Said now, not once the story is redrawn: a redraw is over only after the story's animations.
    this.emitStoryCodeUpdated(storyId);
    await this.rerenderStory(storyId);
  }

  /** Draws a story as its file has it again. */
  async resetStoryCode({ storyId }: StoryCodePayload): Promise<void> {
    const loaded = await this.loadStoryForCode(storyId);
    if (!loaded) {
      return;
    }
    this.storyCodes.delete(storyId);
    this.emitStoryCodeUpdated(storyId);
    if (loaded.store.getRenderFromCode(loaded.story)) {
      loaded.store.setRenderFromCode(loaded.story, undefined);
      await this.rerenderStory(storyId);
    }
  }

  // A story prepared again, after its file or the preview config changed, is drawn as its file
  // has it, so what was typed for the story it replaced is no longer its code.
  private async dropStaleStoryCodes() {
    for (const [storyId, typed] of this.storyCodes) {
      const loaded = await this.loadStoryForCode(storyId);
      if (loaded?.story !== typed.story && this.storyCodes.get(storyId) === typed) {
        this.storyCodes.delete(storyId);
        this.emitStoryCodeUpdated(storyId);
      }
    }
  }

  // Used by docs to render a story to a given element
  // Note this short-circuits the `prepare()` phase of the StoryRender,
  // main to be consistent with the previous behaviour. In the future,
  // we will change it to go ahead and load the story, which will end up being
  // "instant", although async.
  renderStoryToElement(
    story: PreparedStory<TRenderer>,
    element: TRenderer['canvasElement'],
    callbacks: RenderContextCallbacks<TRenderer>,
    options: StoryRenderOptions
  ) {
    if (!this.renderToCanvas || !this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({
        methodName: 'renderStoryToElement',
      });
    }

    const render = new StoryRender<TRenderer>(
      this.channel,
      this.storyStoreValue,
      this.renderToCanvas,
      callbacks,
      story.id,
      'docs',
      options,
      story
    );
    render.renderToElement(element);

    this.storyRenders.push(render);

    return async () => {
      await this.teardownRender(render);
    };
  }

  async teardownRender(
    render: StoryRender<TRenderer> | CsfDocsRender<TRenderer> | MdxDocsRender<TRenderer>,
    { viewModeChanged }: { viewModeChanged?: boolean } = {}
  ) {
    this.storyRenders = this.storyRenders.filter((r) => r !== render);
    await render?.teardown?.({ viewModeChanged });
  }

  // API
  async loadStory({ storyId }: { storyId: StoryId }) {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'loadStory' });
    }

    return this.storyStoreValue.loadStory({ storyId });
  }

  getStoryContext(story: PreparedStory<TRenderer>, { forceInitialArgs = false } = {}) {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'getStoryContext' });
    }

    return this.storyStoreValue.getStoryContext(story, { forceInitialArgs });
  }

  async extract(options?: { includeDocsOnly: boolean }) {
    if (!this.storyStoreValue) {
      throw new CalledPreviewMethodBeforeInitializationError({ methodName: 'extract' });
    }

    if (this.previewEntryError) {
      throw this.previewEntryError;
    }

    await this.storyStoreValue.cacheAllCSFFiles();

    return this.storyStoreValue.extract(options);
  }

  // UTILITIES

  renderPreviewEntryError(reason: string, err: Error) {
    this.previewEntryError = err;
    logger.error(reason);
    logger.error(err);
    this.channel.emit(CONFIG_ERROR, err);
  }
}
