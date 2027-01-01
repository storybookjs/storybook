export type Framework = (typeof supportedFrameworks)[number];

// TODO: sync this/pull this from core
export const supportedFrameworks = [
  'angular',
  'astro',
  // TODO(SB 11.1): re-enable Ember support once the community ember-storybook package supports SB11 — https://github.com/ember-integrations/ember-storybook/issues/123 (also merge https://github.com/ember-integrations/ember-storybook/pull/122) and it is released.
  // 'ember',
  'html-vite',
  'nextjs',
  'nextjs-vite',
  'nuxt',
  'preact-vite',
  'qwik',
  'react-native-web-vite',
  'react-rsbuild',
  'react-vite',
  'react-webpack5',
  'server-webpack5',
  'solid',
  'svelte-vite',
  'sveltekit',
  'vue3-rsbuild',
  'vue3-vite',
  'react-native',
  'web-components-vite',
] as const;

export const supportedFrameworksNames = {
  'html-vite': 'HTML with Vite',
  'preact-vite': 'Preact with Vite',
  'react-native-web-vite': 'React Native Web with Vite',
  'react-rsbuild': 'React with Rsbuild',
  'react-vite': 'React with Vite',
  'react-webpack5': 'React with Webpack 5',
  'server-webpack5': 'Server with Webpack 5',
  'svelte-vite': 'Svelte with Vite',
  'vue3-rsbuild': 'Vue 3 with Rsbuild',
  'vue3-vite': 'Vue 3 with Vite',
  'web-components-vite': 'Web Components with Vite',
  angular: 'Angular',
  astro: 'Astro',
  // TODO(SB 11.1): re-enable Ember support once the community ember-storybook package supports SB11 — https://github.com/ember-integrations/ember-storybook/issues/123 (also merge https://github.com/ember-integrations/ember-storybook/pull/122) and it is released.
  // ember: 'Ember',
  nextjs: 'NextJS',
  'nextjs-vite': 'NextJS with Vite',
  nuxt: 'Nuxt',
  qwik: 'Qwik',
  solid: 'Solid',
  sveltekit: 'SvelteKit',
  'react-native': 'React Native',
} satisfies Record<Framework, string>;
