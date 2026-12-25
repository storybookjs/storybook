import type { Plugin } from 'vite';

export async function templateCompilation(): Promise<Plugin> {
  return {
    name: 'storybook:vue-template-compilation',
    config: () => ({
      resolve: {
        alias: [{ find: /^vue$/, replacement: 'vue/dist/vue.esm-bundler.js' }],
      },
    }),
  } satisfies Plugin;
}
