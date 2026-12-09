import { defineMain } from '@storybook/web-components-vite/node';

export default defineMain({
  stories: ['../src/**/*.stories.ts'],
  addons: ['@storybook/addon-docs'],
  framework: {
    name: '@storybook/web-components-vite',
    options: { customElementsManifest: ['../node_modules/@awesome.me/webawesome/dist/custom-elements.json'] },
  },
  // The images and pages of the docs site that examples load, at the paths the docs write, and Web
  // Awesome's build for a browser without a bundler, at `/dist`, where the docs site has it.
  staticDirs: ['../public', { from: '../node_modules/@awesome.me/webawesome/dist-cdn', to: '/dist' }],
  core: { disableTelemetry: true },
});
