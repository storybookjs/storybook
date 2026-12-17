import {
  getActiveDocgenTrace,
  traceDocgenInput,
} from '../../../../../common/utils/docgen-trace.ts';
import type { DocgenMiddleware, DocgenProviderInput } from '../types.ts';

/** The inputs of each call of the provider below. */
export const calls: (readonly DocgenProviderInput[])[] = [];

export interface FixtureProviderOptions {
  traced?: boolean;
  wrapDownstream?: boolean;
}

/**
 * A provider that has a payload for every input but the one whose entry id is `broken`. The payload
 * of `uncloneable` holds a function, which cannot cross to the main thread.
 */
export const createDocgenProvider =
  (options?: FixtureProviderOptions): DocgenMiddleware =>
  (nextDocgen) =>
  async (inputs) => {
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
              const tsconfig = '/repo/tsconfig.json';
              const storyPath = `/repo/${input.entry.id}.stories.tsx`;
              trace.input.tsconfig = tsconfig;
              trace.input.entryFiles.add(tsconfig);
              trace.input.entryFiles.add(storyPath);
              trace.batch.files.set(tsconfig, { mtimeMs: 100, imports: [] });
              trace.batch.files.set(storyPath, { mtimeMs: 100, imports: [] });
              trace.batch.projects.set(tsconfig, [storyPath]);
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
