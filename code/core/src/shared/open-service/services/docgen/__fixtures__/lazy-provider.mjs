/** A docgen provider module that records its loading and each creation, and appends its name. */
import { loaded } from './load-log.mjs';

loaded.push('lazy-provider');

export const created = [];

export const createDocgenProvider = (options) => {
  created.push(options);
  return (next) => async (input) => {
    const downstream = await next(input);
    return {
      id: input.entry.id,
      chain: [...(downstream?.chain ?? []), 'lazy'],
      detail: input.detail,
      options,
    };
  };
};
