import { defineMain } from "@storybook/svelte-vite/node";

export default defineMain({
	stories: ["../src/**/*.stories.svelte"],
	addons: ["@storybook/addon-docs"],
	framework: "@storybook/svelte-vite",
	core: { disableTelemetry: true },
	// Images that examples refer to by absolute path.
	staticDirs: ["../static"],
	viteFinal: (config) => {
		// The packages that come from ../../code are not pre-bundled: dev hung on them otherwise.
		config.optimizeDeps = {
			...config.optimizeDeps,
			exclude: [...(config.optimizeDeps?.exclude ?? []), "@storybook/svelte", "@storybook/svelte-vite"],
		};
		return config;
	},
});
