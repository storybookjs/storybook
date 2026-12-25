declare var FEATURES: import('storybook/internal/types').StorybookConfigRaw['features'];

declare module '@storybook/nextjs/image-loader' {
  const loader: import('next/image').ImageLoader;
  export default loader;
}
