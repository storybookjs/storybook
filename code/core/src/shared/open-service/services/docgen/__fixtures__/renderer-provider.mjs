/** A docgen provider module that records each creation and appends its name to the payload. */
export const created = [];

export const createDocgenProvider = (options) => {
  created.push(options);
  return (next) => async (input) => {
    const downstream = await next(input);
    return {
      id: input.entry.id,
      chain: [...(downstream?.chain ?? []), 'renderer'],
      detail: input.detail,
      options,
    };
  };
};
