import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { defineMain } from '@storybook/web-components-vite/node';

const cdn = fileURLToPath(new URL('../node_modules/@awesome.me/webawesome/dist-cdn', import.meta.url));

export default defineMain({
  stories: ['../src/**/*.stories.ts'],
  addons: ['@storybook/addon-docs'],
  framework: {
    name: '@storybook/web-components-vite',
    options: { customElementsManifest: ['../node_modules/@awesome.me/webawesome/dist/custom-elements.json'] },
  },
  // The images and pages of the docs site that examples load, at the paths the docs write, and Web
  // Awesome's build for a browser without a bundler, at `dist`, as the docs site has it.
  staticDirs: ['../public', { from: '../node_modules/@awesome.me/webawesome/dist-cdn', to: '/dist' }],
  // Every component, defined before a story is first drawn, so components upgrade in the same order
  // on the first drawing as on a redraw. From the same copy as the loader in `preview-head.html`.
  previewHead: head =>
    `${head}\n<script type="module">\n${readdirSync(`${cdn}/components`)
      .map(name => `  import './dist/components/${name}/${name}.js';`)
      .join('\n')}\n</script>`,
  core: { disableTelemetry: true },
});
