/* eslint-disable local-rules/no-uncategorized-errors */
import type { Globals } from 'storybook/internal/types';
import {
  type Args,
  type ArgsStoryFn,
  type RenderContext,
  type StoryContext,
} from 'storybook/internal/types';

import type { PreviewWeb } from 'storybook/preview-api';
import type { App, ComponentPropsOptions } from 'vue';
import { camelize, createApp, h, isReactive, isVNode, reactive, toRaw } from 'vue';

import { getTemplates } from './decorateStory.ts';
import type { StoryFnVueReturnType, StoryID, VueRenderer } from './types.ts';

export const render: ArgsStoryFn<VueRenderer> = (props, context) => {
  const { id, component: Component } = context;
  if (!Component) {
    throw new Error(
      `Unable to render story ${id} as the component annotation is missing from the default export`
    );
  }

  return () => h(Component, props, getSlots(props, Component));
};

export const setup = <AppHostElement = any>(
  fn: (app: App<AppHostElement>, storyContext?: StoryContext<VueRenderer>) => unknown
) => {
  globalThis.PLUGINS_SETUP_FUNCTIONS ??= new Set();
  globalThis.PLUGINS_SETUP_FUNCTIONS.add(fn);
};

const runSetupFunctions = async (
  app: App,
  storyContext: StoryContext<VueRenderer>
): Promise<void> => {
  if (globalThis && globalThis.PLUGINS_SETUP_FUNCTIONS) {
    await Promise.all([...globalThis.PLUGINS_SETUP_FUNCTIONS].map((fn) => fn(app, storyContext)));
  }
};

const map = new Map<
  VueRenderer['canvasElement'] | StoryID,
  {
    vueApp: ReturnType<typeof createApp>;
    reactiveArgs: Args;
    reactiveGlobals: Globals;
    templates: unknown[];
  }
>();

export async function renderToCanvas(
  { storyFn, forceRemount, showMain, showException, storyContext, id }: RenderContext<VueRenderer>,
  canvasElement: VueRenderer['canvasElement']
) {
  // The errorHandler reports errors from the mount or update below, which a later showMain would hide.
  showMain();

  const existingApp = map.get(canvasElement);

  // if the story is already rendered and we are not forcing a remount, we just update the reactive args
  // In docs, a globals change always needs a new app, because the mounted one keeps the story
  // function's first result.
  const globalsChanged =
    !!existingApp && haveGlobalsChanged(existingApp.reactiveGlobals, storyContext.globals);
  if (existingApp && !forceRemount && !(globalsChanged && storyContext.viewMode === 'docs')) {
    // normally storyFn should be call once only in setup function,but because the nature of react and how storybook rendering the decorators
    // we need to call here to run the decorators again
    // i may wrap each decorator in memoized function to avoid calling it if the args are not changed
    const element = storyFn(); // call the story function to get the root element with all the decorators

    // On the canvas, only a changed template is worth losing the story's state for.
    if (!globalsChanged || haveSameItems(getTemplates(element), existingApp.templates)) {
      const args = getArgs(element, storyContext); // get args in case they are altered by decorators otherwise use the args from the context

      updateArgs<Args>(existingApp.reactiveArgs, args);
      updateArgs<Globals>(existingApp.reactiveGlobals, storyContext.globals);
      return () => {
        teardown(existingApp.vueApp, canvasElement);
      };
    }
  }

  if (existingApp) {
    teardown(existingApp.vueApp, canvasElement);
  }

  // create vue app for the story
  const vueApp = createApp({
    setup() {
      storyContext.args = reactive(storyContext.args);
      storyContext.globals = reactive(storyContext.globals);
      const rootElement = storyFn(); // call the story function to get the root element with all the decorators
      const args = getArgs(rootElement, storyContext); // get args in case they are altered by decorators otherwise use the args from the context
      const appState = {
        vueApp,
        reactiveArgs: reactive(args),
        reactiveGlobals: storyContext.globals,
        templates: getTemplates(rootElement),
      };
      map.set(canvasElement, appState);
      return () => {
        // not passing args here as props
        // treat the rootElement as a component without props
        return h(rootElement);
      };
    },
  });

  vueApp.config.errorHandler = (e: unknown, instance, info) => {
    const preview = (window as Record<string, any>)
      .__STORYBOOK_PREVIEW__ as PreviewWeb<VueRenderer>;
    const isPlaying = preview?.storyRenders.some(
      (renderer) => renderer.id === id && renderer.phase === 'playing'
    );
    // Errors thrown during playing need be shown in the interactions panel.
    if (isPlaying) {
      // Make sure that Vue won't swallow this error, by stacking it as a different event.
      setTimeout(() => {
        throw e;
      }, 0);
    } else {
      showException(e as Error);
    }
  };
  await runSetupFunctions(vueApp, storyContext);
  vueApp.mount(canvasElement);

  return () => {
    teardown(vueApp, canvasElement);
  };
}

function haveSameItems(previous: unknown[], next: unknown[]) {
  return previous.length === next.length && previous.every((item, i) => item === next[i]);
}

function haveGlobalsChanged(previous: Globals, next: Globals) {
  const [previousRaw, nextRaw] = [toRaw(previous), toRaw(next)];
  return [...new Set([...Object.keys(previousRaw), ...Object.keys(nextRaw)])].some(
    (key) => toRaw(previousRaw[key]) !== toRaw(nextRaw[key])
  );
}

/**
 * Passes every arg that is neither a runtime-declared prop nor an event listener as a slot. An arg
 * named like a declared prop always goes to the prop.
 */
function getSlots(props: Args, component: VueRenderer['component']) {
  const runtimeProps = (component as { props?: ComponentPropsOptions }).props;
  const declaredProps = new Set(
    (Array.isArray(runtimeProps) ? runtimeProps : Object.keys(runtimeProps ?? {})).map(camelize)
  );
  const isSlot = (key: string) => !declaredProps.has(key) && !/^on[A-Z]/.test(key);

  const slots = Object.entries(props)
    .filter(([key]) => isSlot(key))
    .map(([key, value]) => [key, typeof value === 'function' ? value : () => value]);

  return Object.fromEntries(slots);
}

/**
 * Get the args from the root element props if it is a vnode otherwise from the context
 *
 * @param element Is the root element of the story
 * @param storyContext Is the story context
 */

function getArgs(element: StoryFnVueReturnType, storyContext: StoryContext<VueRenderer, Args>) {
  return element.props && isVNode(element) ? element.props : storyContext.args;
}

/**
 * Update the reactive args
 *
 * @param reactiveArgs
 * @param nextArgs
 * @returns
 */
export function updateArgs<
  T extends {
    [name: string]: unknown;
  },
>(reactiveArgs: T, nextArgs: T) {
  const currentArgs = isReactive(reactiveArgs) ? reactiveArgs : reactive(reactiveArgs);
  // delete all args in currentArgs that are not in nextArgs
  Object.keys(currentArgs).forEach((key) => {
    if (!(key in nextArgs)) {
      delete currentArgs[key];
    }
  });
  // update currentArgs with nextArgs
  Object.assign(currentArgs, nextArgs);
}

/**
 * Unmount the vue app
 *
 * @private
 * @param storybookApp
 * @param canvasElement
 * @returns Void
 */

function teardown(
  storybookApp: ReturnType<typeof createApp>,
  canvasElement: VueRenderer['canvasElement']
) {
  storybookApp?.unmount();

  if (map.has(canvasElement)) {
    map.delete(canvasElement);
  }
}
