import addonDocs from "@storybook/addon-docs";
import { definePreview } from "@storybook/svelte-vite";
import { themes } from "storybook/theming";

import "../src/app.css";
import WithToaster from "./with-toaster.svelte";

// The stories follow the light or dark mode of the system, as the manager does; a docs page takes
// the mode the system has when it loads.
const dark = window.matchMedia("(prefers-color-scheme: dark)");
const followScheme = () => document.documentElement.classList.toggle("dark", dark.matches);
followScheme();
dark.addEventListener("change", followScheme);

export default definePreview({
	addons: [addonDocs()],
	tags: ["autodocs"],
	decorators: [() => ({ Component: WithToaster })],
	parameters: {
		docs: { toc: true, theme: dark.matches ? themes.dark : themes.light },
	},
});
