import {
  A11yEngineNotLoadedError,
  ElementA11yParameterError,
} from 'storybook/internal/preview-errors';

import type { ContextProp, ContextSpec } from 'axe-core';
import { addons, waitForAnimations } from 'storybook/preview-api';

import { withLinkPaths } from './a11yRunnerUtils.ts';
import { EVENTS } from './constants.ts';
import { type A11yEngine, assertA11yEngine, normalizeEngineResults } from './engine.ts';
import { axeEngine } from './engines/axe.ts';
import type { A11yParameters } from './params.ts';

const channel = addons.getChannel();

const DEFAULT_PARAMETERS = { config: {}, options: {} } as const;

const STORYBOOK_ELEMENTS = ['.sb-wrapper', '#storybook-docs', '#storybook-highlights-root'];

const renderedParametersByStoryId = new Map<string, A11yParameters | undefined>();

export const recordRenderedParameters = (
  storyId: string,
  parameters: A11yParameters | undefined
) => {
  renderedParametersByStoryId.set(storyId, parameters);
};

type SerializedA11yParameters = Omit<A11yParameters, 'engine'> & {
  engine?: ReturnType<A11yEngine['toJSON']>;
};

const parametersForManualRun = (
  storyId: string,
  serializedByManager: SerializedA11yParameters | undefined
): A11yParameters => {
  if (renderedParametersByStoryId.has(storyId)) {
    return renderedParametersByStoryId.get(storyId) ?? DEFAULT_PARAMETERS;
  }
  // The panel sends an empty object until the manager has the story's parameters, so the
  // engine of a story that has not rendered yet is unknown.
  if (serializedByManager === undefined || Object.keys(serializedByManager).length === 0) {
    throw new A11yEngineNotLoadedError({ storyId });
  }
  const { engine, ...withoutEngine } = serializedByManager;
  if (engine !== undefined) {
    throw new A11yEngineNotLoadedError({ engineName: engine.name, storyId });
  }
  return withoutEngine;
};

const resolveEngine = (engine: A11yParameters['engine']): A11yEngine => {
  if (engine === undefined) {
    return axeEngine;
  }
  assertA11yEngine(engine, '`parameters.a11y.engine`');
  return engine;
};

const resolveContext = (input: A11yParameters): ContextSpec => {
  const context: ContextSpec = {
    include: globalThis.document?.body,
    exclude: [...STORYBOOK_ELEMENTS],
  };

  if (input.context) {
    const hasInclude =
      typeof input.context === 'object' &&
      'include' in input.context &&
      input.context.include !== undefined;
    const hasExclude =
      typeof input.context === 'object' &&
      'exclude' in input.context &&
      input.context.exclude !== undefined;

    // 1. if context.include exists, use it
    if (hasInclude) {
      context.include = (input.context as any).include as ContextProp;
    } else if (!hasInclude && !hasExclude) {
      // 2. if context exists, but it's not an object with include or exclude, it's an implicit include to be used directly
      context.include = input.context as ContextProp;
    }

    // 3. if context.exclude exists, merge it with the default exclude
    if (hasExclude) {
      context.exclude = (context.exclude as any).concat((input.context as any).exclude);
    }
  }

  return context;
};

// A simple queue to run checks in sequence, because engines such as axe-core can't run in
// parallel.
const queue: (() => Promise<void>)[] = [];
let isRunning = false;

const runNext = async () => {
  if (queue.length === 0) {
    isRunning = false;
    return;
  }

  isRunning = true;
  const next = queue.shift();
  if (next) {
    await next();
  }
  runNext();
};

export const run = async (input: A11yParameters = DEFAULT_PARAMETERS, storyId: string) => {
  if ('element' in input && input.element) {
    throw new ElementA11yParameterError();
  }

  const engine = resolveEngine(input.engine);
  const context = resolveContext(input);
  const { config = {}, options = {} } = input;

  return new Promise<ReturnType<typeof withLinkPaths>>((resolve, reject) => {
    const task = async () => {
      const highlightsRoot = globalThis.document?.getElementById('storybook-highlights-root');
      if (highlightsRoot) {
        highlightsRoot.style.display = 'none';
      }
      try {
        const results = await engine.run({ storyId, context, config, options });
        resolve(withLinkPaths(normalizeEngineResults(results, engine), storyId));
      } catch (error) {
        reject(error);
      } finally {
        if (highlightsRoot) {
          highlightsRoot.style.display = '';
        }
      }
    };

    queue.push(task);

    if (!isRunning) {
      runNext();
    }
  });
};

channel.on(EVENTS.MANUAL, async (storyId: string, input?: SerializedA11yParameters) => {
  try {
    await waitForAnimations();
    const result = await run(parametersForManualRun(storyId, input), storyId);
    // Axe result contains class instances, which telejson deserializes in a
    // way that violates:
    //  Content Security Policy directive: "script-src 'self' 'unsafe-inline'".
    const resultJson = JSON.parse(JSON.stringify(result));
    channel.emit(EVENTS.RESULT, resultJson, storyId);
  } catch (error) {
    channel.emit(EVENTS.ERROR, error);
  }
});
