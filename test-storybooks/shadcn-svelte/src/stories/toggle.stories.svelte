<script module lang="ts">
	import BookmarkIcon from "@lucide/svelte/icons/bookmark";
	import { Toggle } from "$lib/components/ui/toggle/index.js";
	import BoldIcon from "@lucide/svelte/icons/bold";
	import ItalicIcon from "@lucide/svelte/icons/italic";
	import preview from "../../.storybook/preview";

	/** A two-state button that can be either on or off. */
	const { Story } = preview.meta({
		title: "Components/Toggle",
		component: Toggle,
	});
</script>

<Story name="Demo" asChild>
	<Toggle aria-label="Toggle bookmark" size="sm" variant="outline">
		<BookmarkIcon class="group-aria-pressed/toggle:fill-foreground" />
		Bookmark
	</Toggle>
</Story>

<!-- Use `variant="outline"` for an outline style. -->
<Story name="Outline" asChild>
	<div class="flex flex-wrap items-center gap-2">
		<Toggle variant="outline" aria-label="Toggle italic">
			<ItalicIcon />
			Italic
		</Toggle>
		<Toggle variant="outline" aria-label="Toggle bold">
			<BoldIcon />
			Bold
		</Toggle>
	</div>
</Story>

<Story name="With Text" asChild>
	<Toggle aria-label="Toggle italic">
		<ItalicIcon />
		Italic
	</Toggle>
</Story>

<!-- Use the `size` prop to change the size of the toggle. -->
<Story name="Size" asChild>
	<div class="flex flex-wrap items-center gap-2">
		<Toggle variant="outline" aria-label="Toggle small" size="sm">Small</Toggle>
		<Toggle variant="outline" aria-label="Toggle default" size="default">Default</Toggle>
		<Toggle variant="outline" aria-label="Toggle large" size="lg">Large</Toggle>
	</div>
</Story>

<Story name="Disabled" asChild>
	<div class="flex flex-wrap items-center gap-2">
		<Toggle aria-label="Toggle disabled" disabled>Disabled</Toggle>
		<Toggle variant="outline" aria-label="Toggle disabled outline" disabled>Disabled</Toggle>
	</div>
</Story>
