<script module lang="ts">
	import * as Tooltip from "$lib/components/ui/tooltip/index.js";
	import { buttonVariants, Button } from "$lib/components/ui/button/index.js";
	import SaveIcon from "@lucide/svelte/icons/save";
	import { Kbd } from "$lib/components/ui/kbd/index.js";
	import preview from "../../.storybook/preview";

	/** A popup that displays information related to an element when the element receives keyboard focus or the mouse hovers over it. */
	const { Story } = preview.meta({
		title: "Components/Tooltip",
		component: Tooltip.Root,
	});
</script>

<Story name="Demo" asChild>
	<Tooltip.Provider>
		<Tooltip.Root>
			<Tooltip.Trigger class={buttonVariants({ variant: "outline" })}>Hover</Tooltip.Trigger>
			<Tooltip.Content>
				<p>Add to library</p>
			</Tooltip.Content>
		</Tooltip.Root>
	</Tooltip.Provider>
</Story>

<!-- Use the `side` prop to change the position of the tooltip. -->
<Story name="Side" asChild>
	<div class="flex flex-wrap gap-2">
		<Tooltip.Root>
			<Tooltip.Trigger class={buttonVariants({ variant: "outline", class: "w-fit capitalize" })}>
				left
			</Tooltip.Trigger>
			<Tooltip.Content side="left">
				<p>Add to library</p>
			</Tooltip.Content>
		</Tooltip.Root>
		<Tooltip.Root>
			<Tooltip.Trigger class={buttonVariants({ variant: "outline", class: "w-fit capitalize" })}>
				top
			</Tooltip.Trigger>
			<Tooltip.Content side="top">
				<p>Add to library</p>
			</Tooltip.Content>
		</Tooltip.Root>
		<Tooltip.Root>
			<Tooltip.Trigger class={buttonVariants({ variant: "outline", class: "w-fit capitalize" })}>
				bottom
			</Tooltip.Trigger>
			<Tooltip.Content side="bottom">
				<p>Add to library</p>
			</Tooltip.Content>
		</Tooltip.Root>
		<Tooltip.Root>
			<Tooltip.Trigger class={buttonVariants({ variant: "outline", class: "w-fit capitalize" })}>
				right
			</Tooltip.Trigger>
			<Tooltip.Content side="right">
				<p>Add to library</p>
			</Tooltip.Content>
		</Tooltip.Root>
	</div>
</Story>

<Story name="With Keyboard Shortcut" asChild>
	<Tooltip.Root>
		<Tooltip.Trigger class={buttonVariants({ variant: "outline", size: "icon-sm" })}>
			<SaveIcon />
		</Tooltip.Trigger>
		<Tooltip.Content>
			Save Changes <Kbd>S</Kbd>
		</Tooltip.Content>
	</Tooltip.Root>
</Story>

<!-- Show a tooltip on a disabled button by wrapping it with a span. -->
<Story name="Disabled Button" asChild>
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<span {...props} class="inline-block w-fit">
					<Button variant="outline" disabled>Disabled</Button>
				</span>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content>
			<p>This feature is currently unavailable</p>
		</Tooltip.Content>
	</Tooltip.Root>
</Story>
