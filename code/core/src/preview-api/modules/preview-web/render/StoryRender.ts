import type { Channel } from 'storybook/internal/channels';
import {
  PLAY_FUNCTION_THREW_EXCEPTION,
  STORY_FINISHED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
  type StoryFinishedPayload,
  UNHANDLED_ERRORS_WHILE_PLAYING,
} from 'storybook/internal/core-events';
import {
  MountMustBeDestructuredError,
  NoStoryMountedError,
} from 'storybook/internal/preview-errors';
import type {
  Canvas,
  PreparedStory,
  RenderContext,
  RenderContextCallbacks,
  RenderToCanvas,
  Renderer,
  StoryContext,
  StoryContextWithArgTypes,
  StoryId,
  StoryRenderOptions,
  TeardownRenderToCanvas,
} from 'storybook/internal/types';

import type { UserEventObject } from 'storybook/test';

import type { HooksContext } from '../../addons/index.ts';
import { type StoryStore, hideArgTypes } from '../../store/index.ts';
import type { Render, RenderType } from './Render.ts';
import { PREPARE_ABORTED } from './Render.ts';
import { isTestEnvironment, pauseAnimations, waitForAnimations } from './animation-utils.ts';

const { AbortController } = globalThis;

export type RenderPhase =
  | 'preparing'
  | 'loading'
  | 'beforeEach'
  | 'rendering'
  | 'playing'
  | 'played'
  | 'completing'
  | 'completed'
  | 'afterEach'
  | 'finished'
  | 'aborted'
  | 'errored';

export function serializeError(error: any) {
  try {
    const { name = 'Error', message = String(error), stack } = error;
    return { name, message, stack };
  } catch (e) {
    return { name: 'Error', message: String(error) };
  }
}

export class StoryRender<TRenderer extends Renderer> implements Render<TRenderer> {
  public readonly renderId: number;

  public type: RenderType = 'story';

  public story?: PreparedStory<TRenderer>;

  public phase?: RenderPhase;

  private abortController: AbortController;

  private canvasElement?: TRenderer['canvasElement'];

  private notYetRendered = true;

  private drawnBy?: PreparedStory<TRenderer>['originalStoryFn'];

  private rerenderEnqueued = false;

  public disableKeyListeners = false;

  private teardownRender: TeardownRenderToCanvas = () => {};

  public torndown = false;

  constructor(
    public channel: Channel,
    public store: StoryStore<TRenderer>,
    private renderToScreen: RenderToCanvas<TRenderer>,
    private callbacks: RenderContextCallbacks<TRenderer> & { showStoryDuringRender?: () => void },
    public id: StoryId,
    public viewMode: StoryContext<TRenderer>['viewMode'],
    public renderOptions: StoryRenderOptions = { autoplay: true, forceInitialArgs: false },
    story?: PreparedStory<TRenderer>
  ) {
    this.abortController = new AbortController();
    this.renderId = Date.now();

    // Allow short-circuiting preparing if we happen to already
    // have the story (this is used by docs mode)
    if (story) {
      this.story = story;
      // TODO -- what should the phase be now?
      // TODO -- should we emit the render phase changed event?
      this.phase = 'preparing';
    }
  }

  // `remount` says the render draws the story afresh, in place of the renders under way.
  private async runPhase(
    signal: AbortSignal,
    phase: RenderPhase,
    phaseFn?: () => Promise<void>,
    { remount }: { remount?: boolean } = {}
  ) {
    this.phase = phase;
    this.channel.emit(STORY_RENDER_PHASE_CHANGED, {
      newPhase: this.phase,
      renderId: this.renderId,
      storyId: this.id,
      ...(remount && { remount }),
    });
    if (phaseFn) {
      await phaseFn();
      this.checkIfAborted(signal);
    }
  }

  private checkIfAborted(signal: AbortSignal): boolean {
    if (
      signal.aborted &&
      // A remount replaces the controller; the superseded cycle must not report into the new one.
      signal === this.abortController.signal &&
      !['finished', 'aborted', 'errored'].includes(this.phase as RenderPhase)
    ) {
      this.phase = 'aborted';
      this.channel.emit(STORY_RENDER_PHASE_CHANGED, {
        newPhase: this.phase,
        renderId: this.renderId,
        storyId: this.id,
      });
    }
    return signal.aborted;
  }

  async prepare() {
    await this.runPhase(this.abortController.signal, 'preparing', async () => {
      this.story = await this.store.loadStory({ storyId: this.id });
    });

    if (this.abortController.signal.aborted) {
      await this.store.cleanupStory(this.story as PreparedStory<TRenderer>);
      throw PREPARE_ABORTED;
    }
  }

  // The two story "renders" are equal and have both loaded the same story
  isEqual(other: Render<TRenderer>): boolean {
    return !!(
      this.id === other.id &&
      this.story &&
      this.story === (other as StoryRender<TRenderer>).story
    );
  }

  isPreparing() {
    return ['preparing'].includes(this.phase as RenderPhase);
  }

  isPending() {
    return ['loading', 'beforeEach', 'rendering', 'playing', 'afterEach'].includes(
      this.phase as RenderPhase
    );
  }

  async renderToElement(canvasElement: TRenderer['canvasElement']) {
    this.canvasElement = canvasElement;

    // FIXME: this comment
    // Start the first (initial) render. We don't await here because we need to return the "cleanup"
    // function below right away, so if the user changes story during the first render we can cancel
    // it without having to first wait for it to finish.
    // Whenever the selection changes we want to force the component to be remounted.
    return this.render({ initial: true, forceRemount: true });
  }

  private storyContext() {
    if (!this.story) {
      throw new Error(`Cannot call storyContext before preparing`);
    }
    const { forceInitialArgs } = this.renderOptions;
    return this.store.getStoryContext(this.story, { forceInitialArgs });
  }

  async render({
    initial = false,
    forceRemount = false,
  }: {
    initial?: boolean;
    forceRemount?: boolean;
  } = {}) {
    const { canvasElement } = this;

    if (!this.story) {
      throw new Error('cannot render when not prepared');
    }
    const story = this.story;

    if (!canvasElement) {
      throw new Error('cannot render when canvasElement is unset');
    }

    const {
      id,
      componentId,
      title,
      name,
      tags,
      applyLoaders,
      applyBeforeEach,
      applyAfterEach,
      unboundStoryFn,
      playFunction,
      runStep,
    } = story;

    // A render made of typed code shares no component state with the render of the file, so a
    // swap between them draws the story afresh, as a remount does, and plays it again: a play
    // function may open what the story shows, such as a menu.
    const storyContext = this.storyContext();
    const drawnBy = storyContext.originalStoryFn;
    const drawnByFile = (render: typeof drawnBy | undefined) => render === story.originalStoryFn;
    const remounts =
      forceRemount || (!this.notYetRendered && drawnByFile(drawnBy) !== drawnByFile(this.drawnBy));

    if (remounts && !initial) {
      // NOTE: we don't check the cancel actually worked here, so the previous
      // render could conceivably still be running after this call.
      // We might want to change that in the future.
      this.cancelRender();
      this.abortController = new AbortController();
      // The render before is replaced, its play with it, which may never get to say it is done.
      this.disableKeyListeners = false;
    }

    // We need a stable reference to the signal -- if a re-mount happens the
    // abort controller may be torn down (above) before we actually check the signal.
    const abortSignal = this.abortController.signal;

    let mounted = false;

    const isMountDestructured = story.usesMount;

    try {
      const context: StoryContextWithArgTypes<TRenderer> = {
        ...storyContext,
        viewMode: this.viewMode,
        abortSignal,
        canvasElement,
        loaded: {},
        step: (label, play) => runStep(label, play, hookContext),
        context: null!,
        canvas: {} as Canvas,
        userEvent: {} as UserEventObject,
        renderToCanvas: async () => {
          // Another render than the one that drew the story last, made of code typed for it or the
          // file's again, calls other hooks. Forgotten only now: while this render loaded, the
          // drawing on screen could still call the render before, with its hooks.
          if (this.drawnBy && this.drawnBy !== drawnBy) {
            (context.hooks as HooksContext<TRenderer>).forget(story.undecoratedStoryFn);
          }
          const teardown = await this.renderToScreen(renderContext, canvasElement);
          this.teardownRender = teardown || (() => {});
          mounted = true;
        },
        // The story provides (set in a renderer) a mount function that is a higher order function
        // (context) => (...args) => Canvas
        //
        // Before assigning it to the context, we resolve the context dependency,
        // so that a user can just call it as await mount(...args) in their play function.
        mount: async (...args) => {
          this.callbacks.showStoryDuringRender?.();
          let mountReturn: Awaited<ReturnType<StoryContext['mount']>> = null!;
          await this.runPhase(abortSignal, 'rendering', async () => {
            mountReturn = await story.mount(context)(...args);
          });

          // start playing phase if mount is used inside a play function
          if (isMountDestructured) {
            await this.runPhase(abortSignal, 'playing');
          }
          return mountReturn;
        },
      };

      context.context = context;
      const hookContext = hideArgTypes(context);

      const renderContext: RenderContext<TRenderer> = {
        componentId,
        title,
        id,
        name,
        tags,
        ...this.callbacks,
        showError: (error) => {
          this.phase = 'errored';
          return this.callbacks.showError(error);
        },
        showException: (error) => {
          this.phase = 'errored';
          return this.callbacks.showException(error);
        },
        forceRemount: remounts || this.notYetRendered,
        storyContext: context,
        storyFn: () => unboundStoryFn(context),
        unboundStoryFn,
      };
      await this.runPhase(
        abortSignal,
        'loading',
        async () => {
          context.loaded = await applyLoaders(hookContext);
        },
        { remount: remounts }
      );

      if (abortSignal.aborted) {
        return;
      }

      const cleanupCallbacks = await applyBeforeEach(hookContext);
      this.store.addCleanupCallbacks(story, ...cleanupCallbacks);

      if (this.checkIfAborted(abortSignal)) {
        return;
      }

      if (!mounted && !isMountDestructured) {
        await context.mount();
      }

      this.notYetRendered = false;
      this.drawnBy = drawnBy;

      if (abortSignal.aborted) {
        return;
      }

      const ignoreUnhandledErrors =
        this.story.parameters?.test?.dangerouslyIgnoreUnhandledErrors === true;

      const unhandledErrors: Set<unknown> = new Set<unknown>();
      const onError = (event: ErrorEvent) => {
        if (event.error) {
          unhandledErrors.add(event.error);
        }
      };
      const onUnhandledRejection = (event: PromiseRejectionEvent) => {
        if (event.reason) {
          unhandledErrors.add(event.reason);
        }
      };

      // The phase should be 'rendering' but it might be set to 'aborted' by another render cycle
      if (this.renderOptions.autoplay && remounts && playFunction && this.phase !== 'errored') {
        window?.addEventListener?.('error', onError);
        window?.addEventListener?.('unhandledrejection', onUnhandledRejection);
        const stopListening = () => {
          window?.removeEventListener?.('unhandledrejection', onUnhandledRejection);
          window?.removeEventListener?.('error', onError);
        };
        this.disableKeyListeners = true;
        // A play cannot be stopped: once a remount replaced this render, it runs to its end, but
        // reports nothing into the render that replaced it.
        const superseded = () => abortSignal !== this.abortController.signal;
        try {
          if (!isMountDestructured) {
            context.mount = async () => {
              throw new MountMustBeDestructuredError({ playFunction: playFunction.toString() });
            };
            await this.runPhase(abortSignal, 'playing', async () => playFunction(hookContext));
          } else {
            // when mount is used the playing phase will start later, right after mount is called in the play function
            await playFunction(hookContext);
          }
          if (superseded()) {
            return;
          }

          if (!mounted) {
            throw new NoStoryMountedError();
          }
          this.checkIfAborted(abortSignal);

          if (!ignoreUnhandledErrors && unhandledErrors.size > 0) {
            await this.runPhase(abortSignal, 'errored');
          } else {
            await this.runPhase(abortSignal, 'played');
          }
        } catch (error) {
          if (superseded()) {
            return;
          }
          // Remove the loading screen, even if there was an error before rendering
          this.callbacks.showStoryDuringRender?.();

          await this.runPhase(abortSignal, 'errored', async () => {
            this.channel.emit(PLAY_FUNCTION_THREW_EXCEPTION, serializeError(error));
          });

          // Played on typed code, it fails in the Interactions panel and leaves the story drawn: the
          // code may no longer have what it plays with.
          if (this.story.parameters.throwPlayFunctionExceptions !== false && drawnByFile(drawnBy)) {
            throw error;
          }
          console.error(error);
        } finally {
          stopListening();
        }
        if (!ignoreUnhandledErrors && unhandledErrors.size > 0) {
          this.channel.emit(
            UNHANDLED_ERRORS_WHILE_PLAYING,
            Array.from(unhandledErrors).map(serializeError)
          );
        }
        this.disableKeyListeners = false;

        if (abortSignal.aborted) {
          return;
        }
      }

      await this.runPhase(abortSignal, 'completing', async () => {
        if (isTestEnvironment()) {
          this.store.addCleanupCallbacks(story, pauseAnimations());
        } else {
          await waitForAnimations(abortSignal);
        }
      });

      if (abortSignal.aborted) {
        return;
      }

      await this.runPhase(abortSignal, 'completed', async () => {
        this.channel.emit(STORY_RENDERED, id);
      });

      if (this.phase !== 'errored') {
        await this.runPhase(abortSignal, 'afterEach', async () => {
          await applyAfterEach(hookContext);
        });
      }

      const hasUnhandledErrors = !ignoreUnhandledErrors && unhandledErrors.size > 0;

      const hasSomeReportsFailed = context.reporting.reports.some(
        (report) => report.status === 'failed'
      );

      const hasStoryErrored = hasUnhandledErrors || hasSomeReportsFailed;

      await this.runPhase(abortSignal, 'finished', async () =>
        this.channel.emit(STORY_FINISHED, {
          storyId: id,
          status: hasStoryErrored ? 'error' : 'success',
          reporters: context.reporting.reports,
        } as StoryFinishedPayload)
      );
    } catch (err) {
      this.phase = 'errored';
      this.callbacks.showException(err as Error);

      await this.runPhase(abortSignal, 'finished', async () =>
        this.channel.emit(STORY_FINISHED, {
          storyId: id,
          status: 'error',
          reporters: [],
        } as StoryFinishedPayload)
      );
    }

    // If a rerender was enqueued during the render, clear the queue and render again
    if (this.rerenderEnqueued) {
      this.rerenderEnqueued = false;
      this.render();
    }
  }

  /**
   * Rerender the story. If the story is currently pending (loading/rendering), the rerender will be
   * enqueued, and will be executed after the current render is completed. Rerendering while playing
   * will not be enqueued, and will be executed immediately, to support rendering args changes while
   * playing.
   */
  async rerender() {
    if (this.isPending() && this.phase !== 'playing') {
      this.rerenderEnqueued = true;
    } else {
      return this.render();
    }
  }

  async remount() {
    await this.teardown();
    return this.render({ forceRemount: true });
  }

  // If the story is torn down (either a new story is rendered or the docs page removes it)
  // we need to consider the fact that the initial render may not be finished
  // (possibly the loaders or the play function are still running). We use the controller
  // as a method to abort them, ASAP, but this is not foolproof as we cannot control what
  // happens inside the user's code.
  cancelRender() {
    this.abortController.abort();
  }

  cancelPlayFunction() {
    if (this.phase === 'playing') {
      this.abortController.abort();
      this.runPhase(this.abortController.signal, 'aborted');
    }
  }

  async teardown({ keepRenderedDom = false }: { keepRenderedDom?: boolean } = {}) {
    this.torndown = true;
    this.cancelRender();

    // If the story has loaded, we need to clean up
    if (this.story) {
      await this.store.cleanupStory(this.story);
    }

    // Check if we're done loading/rendering/playing. If not, we may have to reload the page.
    // Wait several ticks that may be needed to handle the abort, then try again.
    // Note that there's a max of 5 nested timeouts before they're no longer "instant".
    for (let i = 0; i < 3; i += 1) {
      if (!this.isPending()) {
        // When the same story is about to be re-rendered (e.g. after an HMR update), keep
        // the current DOM mounted until the new render commits: unmounting it here collapses
        // the document, which makes the browser clamp the scroll position to 0 (#22057).
        if (!keepRenderedDom) {
          await this.teardownRender();
        }
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    // If we still haven't completed, reload the page (iframe) to ensure we have a clean slate
    // for the next render. Since the reload can take a brief moment to happen, we want to stop
    // further rendering by awaiting a never-resolving promise (which is destroyed on reload).
    window?.location?.reload?.();
    await new Promise(() => {});
  }
}
