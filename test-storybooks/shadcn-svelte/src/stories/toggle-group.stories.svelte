<script module lang="ts">
	import BoldIcon from "@lucide/svelte/icons/bold";
	import ItalicIcon from "@lucide/svelte/icons/italic";
	import UnderlineIcon from "@lucide/svelte/icons/underline";
	import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import preview from "../../.storybook/preview";

	/** A set of two-state buttons that can be toggled on or off. */
	const { Story } = preview.meta({
		title: "Components/Toggle Group",
		component: ToggleGroup.Root,
	});
</script>

<script lang="ts">
	let fontWeight = $state("normal");
</script>

<Story name="Demo" asChild>
	<ToggleGroup.Root variant="outline" type="multiple">
		<ToggleGroup.Item value="bold" aria-label="Toggle bold">
			<BoldIcon />
		</ToggleGroup.Item>
		<ToggleGroup.Item value="italic" aria-label="Toggle italic">
			<ItalicIcon />
		</ToggleGroup.Item>
		<ToggleGroup.Item value="strikethrough" aria-label="Toggle strikethrough">
			<UnderlineIcon />
		</ToggleGroup.Item>
	</ToggleGroup.Root>
</Story>

<!-- Use `variant="outline"` for an outline style. -->
<Story name="Outline" asChild>
	<ToggleGroup.Root variant="outline" type="single" value="all">
		<ToggleGroup.Item value="all" aria-label="Toggle all">All</ToggleGroup.Item>
		<ToggleGroup.Item value="missed" aria-label="Toggle missed">Missed</ToggleGroup.Item>
	</ToggleGroup.Root>
</Story>

<!-- Use the `size` prop to change the size of the toggle group. -->
<Story name="Size" asChild>
	<div class="flex flex-col gap-4">
		<ToggleGroup.Root type="single" size="sm" value="top" variant="outline">
			<ToggleGroup.Item value="top" aria-label="Toggle top" class="capitalize">
				top
			</ToggleGroup.Item>
			<ToggleGroup.Item value="bottom" aria-label="Toggle bottom" class="capitalize">
				bottom
			</ToggleGroup.Item>
			<ToggleGroup.Item value="left" aria-label="Toggle left" class="capitalize">
				left
			</ToggleGroup.Item>
			<ToggleGroup.Item value="right" aria-label="Toggle right" class="capitalize">
				right
			</ToggleGroup.Item>
		</ToggleGroup.Root>
		<ToggleGroup.Root type="single" value="top" variant="outline">
			<ToggleGroup.Item value="top" aria-label="Toggle top" class="capitalize">
				top
			</ToggleGroup.Item>
			<ToggleGroup.Item value="bottom" aria-label="Toggle bottom" class="capitalize">
				bottom
			</ToggleGroup.Item>
			<ToggleGroup.Item value="left" aria-label="Toggle left" class="capitalize">
				left
			</ToggleGroup.Item>
			<ToggleGroup.Item value="right" aria-label="Toggle right" class="capitalize">
				right
			</ToggleGroup.Item>
		</ToggleGroup.Root>
	</div>
</Story>

<!-- Use `spacing` to add spacing between toggle group items. -->
<Story name="Spacing" asChild>
	<ToggleGroup.Root type="single" size="sm" value="top" variant="outline" spacing={2}>
		<ToggleGroup.Item value="top" aria-label="Toggle top" class="capitalize">
			top
		</ToggleGroup.Item>
		<ToggleGroup.Item value="bottom" aria-label="Toggle bottom" class="capitalize">
			bottom
		</ToggleGroup.Item>
		<ToggleGroup.Item value="left" aria-label="Toggle left" class="capitalize">
			left
		</ToggleGroup.Item>
		<ToggleGroup.Item value="right" aria-label="Toggle right" class="capitalize">
			right
		</ToggleGroup.Item>
	</ToggleGroup.Root>
</Story>

<!-- Use `orientation="vertical"` for vertical toggle groups. -->
<Story name="Vertical" asChild>
	<ToggleGroup.Root type="multiple" orientation="vertical" spacing={1} value={["bold", "italic"]}>
		<ToggleGroup.Item value="bold" aria-label="Toggle bold">
			<BoldIcon />
		</ToggleGroup.Item>
		<ToggleGroup.Item value="italic" aria-label="Toggle italic">
			<ItalicIcon />
		</ToggleGroup.Item>
		<ToggleGroup.Item value="underline" aria-label="Toggle underline">
			<UnderlineIcon />
		</ToggleGroup.Item>
	</ToggleGroup.Root>
</Story>

<Story name="Disabled" asChild>
	<ToggleGroup.Root disabled type="single">
		<ToggleGroup.Item value="bold" aria-label="Toggle bold">
			<BoldIcon />
		</ToggleGroup.Item>
		<ToggleGroup.Item value="italic" aria-label="Toggle italic">
			<ItalicIcon />
		</ToggleGroup.Item>
		<ToggleGroup.Item value="strikethrough" aria-label="Toggle strikethrough">
			<UnderlineIcon />
		</ToggleGroup.Item>
	</ToggleGroup.Root>
</Story>

<!-- A custom toggle group example. -->
<Story name="Custom" asChild>
	<Field.Field>
		<Field.Label>Font Weight</Field.Label>
		<ToggleGroup.Root type="single" bind:value={fontWeight} variant="outline" spacing={2} size="lg">
			<ToggleGroup.Item
				value="light"
				aria-label="Light"
				class="flex size-16 flex-col items-center justify-center rounded-xl"
			>
				<span class="text-2xl leading-none font-light">Aa</span>
				<span class="text-xs text-muted-foreground">Light</span>
			</ToggleGroup.Item>
			<ToggleGroup.Item
				value="normal"
				aria-label="Normal"
				class="flex size-16 flex-col items-center justify-center rounded-xl"
			>
				<span class="text-2xl leading-none font-normal">Aa</span>
				<span class="text-xs text-muted-foreground">Normal</span>
			</ToggleGroup.Item>
			<ToggleGroup.Item
				value="medium"
				aria-label="Medium"
				class="flex size-16 flex-col items-center justify-center rounded-xl"
			>
				<span class="text-2xl leading-none font-medium">Aa</span>
				<span class="text-xs text-muted-foreground">Medium</span>
			</ToggleGroup.Item>
			<ToggleGroup.Item
				value="bold"
				aria-label="Bold"
				class="flex size-16 flex-col items-center justify-center rounded-xl"
			>
				<span class="text-2xl leading-none font-bold">Aa</span>
				<span class="text-xs text-muted-foreground">Bold</span>
			</ToggleGroup.Item>
		</ToggleGroup.Root>
		<Field.Description>
			Use <code class="rounded-md bg-muted px-1 py-0.5 font-mono">font-{fontWeight}</code> to set the font
			weight.
		</Field.Description>
	</Field.Field>
</Story>
