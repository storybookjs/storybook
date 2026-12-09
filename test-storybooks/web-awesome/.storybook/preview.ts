import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/web-components-vite';
import { themes } from 'storybook/theming';

import '@awesome.me/webawesome/dist/styles/webawesome.css';

// Every component, as a page that imports them all has them: an example can name any tag.
import.meta.glob(
  [
    '../node_modules/@awesome.me/webawesome/dist/components/*/*.js',
    '!../node_modules/@awesome.me/webawesome/dist/components/*/*.styles.js',
  ],
  { eager: true }
);

// The stories follow the light or dark mode of the system, as the manager does: Web Awesome's
// `wa-dark` class for the stories, and Storybook's own dark theme for a docs page, as it loads.
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const followScheme = () => document.documentElement.classList.toggle('wa-dark', dark.matches);
followScheme();
dark.addEventListener('change', followScheme);

export default definePreview({
  addons: [addonDocs()],
  tags: ['autodocs'],
  parameters: { docs: { toc: true, theme: dark.matches ? themes.dark : themes.light } },
});
