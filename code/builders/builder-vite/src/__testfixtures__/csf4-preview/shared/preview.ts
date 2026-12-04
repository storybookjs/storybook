import { definePreview } from 'storybook/internal/csf';

import sharedAddon from './addon.ts';

export default definePreview({
  addons: [sharedAddon],
  parameters: {
    backgrounds: {
      options: {
        light: { name: 'Light', value: '#fff' },
        dark: { name: 'Dark', value: '#000' },
      },
    },
  },
  initialGlobals: {
    backgrounds: { value: 'light' },
  },
});
