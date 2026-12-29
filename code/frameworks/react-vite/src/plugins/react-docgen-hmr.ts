import type { Plugin } from 'vite';

// Fast Refresh accepts the component update, leaving the story's original component reference
// in the store. The callback's import.meta.url still points to the previous module in the ESM cache.
const docgenHmr = `
if (import.meta.hot) {
  import.meta.hot.accept(async (next) => {
    if (!next) return;
    const { Object, JSON } = globalThis;
    const previous = await import(/* @vite-ignore */ import.meta.url);
    if (Object.keys(previous).some((key) =>
      JSON.stringify(previous[key]?.__docgenInfo) !== JSON.stringify(next[key]?.__docgenInfo)
    )) {
      import.meta.hot.invalidate('Component documentation changed');
    }
  });
}
`;

// A component without props can get its first __docgenInfo on the next edit. The previous
// module must already be listening, but only Fast Refresh boundaries should accept updates.
const refreshBoundary = '.validateRefreshBoundaryAndEnqueueUpdate(';
const selfAccept = /^\.hot\.accept\(\s*\(/;

export const reactDocgenHmr = {
  name: 'storybook:react-docgen-hmr',
  apply: 'serve',
  enforce: 'post',
  transform: {
    filter: { code: refreshBoundary },
    async handler(code) {
      if (!code.includes(refreshBoundary)) {
        return;
      }

      const { ImportType, parse } = await import('es-module-lexer');
      const [imports] = await parse(code);
      if (
        !imports.some(
          ({ t: type, e: end }) =>
            type === ImportType.ImportMeta && selfAccept.test(code.slice(end))
        )
      ) {
        return;
      }

      return { code: code + docgenHmr, map: null };
    },
  },
} satisfies Plugin;
