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
  fileMtimes: {} as Record<string, number>,
  importsByFile: {} as Record<string, string[]>,
  description: undefined as string | undefined,
  onExtract: undefined as ((inputs: readonly DocgenProviderInput[]) => void) | undefined,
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
    fixtureState.onExtract?.(inputs);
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
                  sharedRoots: new Set([tsconfig]),
                  files: new Map(),
                };
                trace.batch.projects.set(FIXTURE_PROJECT, projectTrace);
              }
              const recordGraph = (filePath: string, defaultSize: number) => {
                const queue = [filePath];
                while (queue.length > 0) {
                  const current = queue.pop()!;
                  if (projectTrace!.files.has(current)) {
                    continue;
                  }
                  const imports = fixtureState.importsByFile[current] ?? [];
                  projectTrace!.files.set(current, {
                    mtimeMs: fixtureState.fileMtimes[current] ?? fixtureState.mtimeMs,
                    size: defaultSize,
                    imports,
                  });
                  queue.push(...imports);
                }
              };
              recordGraph(tsconfig, 10);
              recordGraph(storyPath, 20);
              trace.input.tsconfigs.add(tsconfig);
              trace.input.rootsByProject.set(FIXTURE_PROJECT, new Set([storyPath]));
              if (options.uncacheable) {
                trace.input.uncacheable = true;
              }
            }
            return {
              id: input.entry.id,
              name: input.entry.id,
              path: `./${input.entry.id}.stories.tsx`,
              ...(fixtureState.description ? { description: fixtureState.description } : {}),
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
