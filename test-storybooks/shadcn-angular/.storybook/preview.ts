import { provideRouter, withHashLocation } from '@angular/router';
import addonDocs from '@storybook/addon-docs';
import { applicationConfig, definePreview } from '@storybook/angular-vite';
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
	// What spartan's docs app gives every example: a router, which `routerLink` and the examples
	// that read the query parameters need. Every path is a route, and the router keeps its path in
	// the hash, so that the frame's own address stays the story's.
	decorators: [
		applicationConfig({ providers: [provideRouter([{ path: '**', children: [] }], withHashLocation())] }),
	],
	parameters: { docs: { toc: true, theme: dark.matches ? themes.dark : themes.light } },
});
