import {
  getActiveDocgenTrace,
  markDocgenMiddlewareTraced,
  traceDocgenInput,
} from '../../../../../common/utils/docgen-trace.ts';
import type { DocgenMiddleware, DocgenProviderInput } from '../types.ts';

/** The inputs of each call of the provider below. */
export const calls: (readonly DocgenProviderInput[])[] = [];

/** Mutable mtime knob for tests verifying snapshot mutation allocation. */
export const fixtureState = {
  mtimeMs: 100,
  tsconfig: '/repo/tsconfig.json',
  projectFiles: ['/repo/button.stories.tsx', '/repo/card.stories.tsx'],
};

export interface FixtureProviderOptions {
  traced?: boolean;
  uncacheable?: boolean;
  wrapDownstream?: boolean;
}

const FIXTURE_PROJECT = {};

/**
 * A provider that has a payload for every input but the one whose entry id is `broken`. The payload
 * of `uncloneable` holds a function, which cannot cross to the main thread.
 */
export const createDocgenProvider = (options?: FixtureProviderOptions): DocgenMiddleware => {
  const middleware: DocgenMiddleware = (nextDocgen) => async (inputs) => {
    if (options?.wrapDownstream) {
      const results = await nextDocgen(inputs);
      return results.map((result) =>
        result.status === 'fulfilled' && result.value
          ? { status: 'fulfilled', value: { ...result.value, description: 'from outer' } }
          : result
      );
    }
    calls.push(inputs);
    if (options?.traced) {
      return Promise.allSettled(
        inputs.map((input) =>
          traceDocgenInput(input, () => {
            const trace = getActiveDocgenTrace();
            if (trace) {
              const tsconfig = fixtureState.tsconfig;
              const storyPath = `/repo/${input.entry.id}.stories.tsx`;
              let projectTrace = trace.batch.projects.get(FIXTURE_PROJECT);
              if (!projectTrace) {
                projectTrace = {
                  tsconfig,
                  fileNames: [...fixtureState.projectFiles],
                  files: new Map(),
                };
                trace.batch.projects.set(FIXTURE_PROJECT, projectTrace);
              }
              projectTrace.files.set(tsconfig, {
                mtimeMs: fixtureState.mtimeMs,
                size: 10,
                imports: [],
              });
              projectTrace.files.set(storyPath, {
                mtimeMs: fixtureState.mtimeMs,
                size: 20,
                imports: [],
              });
              trace.input.tsconfigs.add(tsconfig);
              trace.input.rootsByProject.set(FIXTURE_PROJECT, new Set([tsconfig, storyPath]));
              if (options.uncacheable) {
                trace.input.uncacheable = true;
              }
            }
            return {
              id: input.entry.id,
              name: input.entry.id,
              path: `./${input.entry.id}.stories.tsx`,
              jsDocTags: {},
            };
          })
        )
      );
    }
    return inputs.map(({ entry }) =>
      entry.id === 'broken'
        ? { status: 'rejected', reason: new Error('broken') }
        : {
            status: 'fulfilled',
            value: {
              id: entry.id,
              name: entry.id,
              path: '',
              jsDocTags: {},
              ...(entry.id === 'uncloneable' && { render: () => null }),
            },
          }
    );
  };

  return options?.traced ? markDocgenMiddlewareTraced(middleware) : middleware;
};
