import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/angular-vite';
import { themes } from 'storybook/theming';

import '../src/styles.css';

// The stories follow the light or dark mode of the system, as the manager does: spartan's `dark`
// class for the stories, and Storybook's own dark theme for a docs page, as it loads.
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const followScheme = () => document.documentElement.classList.toggle('dark', dark.matches);
followScheme();
dark.addEventListener('change', followScheme);

export default definePreview({
	addons: [addonDocs()],
	tags: ['autodocs'],
	parameters: { docs: { toc: true, theme: dark.matches ? themes.dark : themes.light } },
});
