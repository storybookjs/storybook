import type { DocgenMiddleware, DocgenProviderInput } from '../types.ts';

/** The inputs of each call of the provider below. */
export const calls: (readonly DocgenProviderInput[])[] = [];

/**
 * A provider that has a payload for every input but the one whose entry id is `broken`. The payload
 * of `uncloneable` holds a function, which cannot cross to the main thread.
 */
export const createDocgenProvider = (): DocgenMiddleware => () => async (inputs) => {
  calls.push(inputs);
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
