import type { Plugin } from 'vite';

// Fast Refresh accepts the component update, leaving the story's original component reference
// in the store. The callback's import.meta.url still points to the previous module in the ESM cache.
const docgenHmr = `
if (import.meta.hot) {
  import.meta.hot.accept(async (next) => {
    if (!next) return;
    const previous = await import(/* @vite-ignore */ import.meta.url);
    if (Object.keys(previous).some((key) =>
      JSON.stringify(previous[key]?.__docgenInfo) !== JSON.stringify(next[key]?.__docgenInfo)
    )) {
      import.meta.hot.invalidate('Component documentation changed');
    }
  });
}
`;

const selfAccept = /import\.meta\.hot\.accept\(\s*\(/;

export const reactDocgenHmr = {
  name: 'storybook:react-docgen-hmr',
  apply: 'serve',
  enforce: 'post',
  transform: {
    filter: { code: '.__docgenInfo' },
    handler(code) {
      if (!code.includes('.__docgenInfo') || !selfAccept.test(code)) {
        return;
      }

      return { code: code + docgenHmr, map: null };
    },
  },
} satisfies Plugin;
