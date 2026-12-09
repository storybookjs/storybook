import { defineMain } from '@storybook/angular-vite/node';

export default defineMain({
	stories: ['../src/**/*.stories.ts'],
	addons: ['@storybook/addon-docs'],
	framework: '@storybook/angular-vite',
	core: { disableTelemetry: true },
	async viteFinal(config) {
		const { mergeConfig } = await import('vite');
		const { default: tailwindcss } = await import('@tailwindcss/vite');
		return mergeConfig(config, { plugins: [tailwindcss()] });
	},
});
