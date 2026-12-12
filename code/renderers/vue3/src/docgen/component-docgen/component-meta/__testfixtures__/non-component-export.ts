const wrap = (options: { emits: string[] }) => () => options.emits;

export const helper = wrap({ emits: ['notAnEvent'] });
