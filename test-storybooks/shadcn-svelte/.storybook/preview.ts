import addonDocs from "@storybook/addon-docs";
import { definePreview } from "@storybook/svelte-vite";
import { themes } from "storybook/theming";

import "../src/app.css";
import AppLayout from "./app-layout.svelte";

export default definePreview({
	addons: [addonDocs()],
	tags: ["autodocs"],
	decorators: [() => ({ Component: AppLayout })],
	parameters: {
		docs: {
			toc: true,
			// The stories follow the system's mode, as shadcn-svelte's docs do; the docs page follows
			// the mode the system has when it loads.
			theme: window.matchMedia("(prefers-color-scheme: dark)").matches ? themes.dark : themes.light,
		},
	},
});
