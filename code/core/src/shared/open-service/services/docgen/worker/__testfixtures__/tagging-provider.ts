import type { DocgenMiddleware } from '../../types.ts';

// Answers with its tag after the tags of the providers below it.
export const createDocgenProvider =
  ({ tag }: { tag: string }): DocgenMiddleware =>
  (nextDocgen) =>
  async (input) => {
    const below = await nextDocgen(input);
    const tags = Array.isArray(below?.tags) ? below.tags : [];
    return { id: 'button', name: 'Button', path: '', jsDocTags: {}, tags: [...tags, tag] };
  };
