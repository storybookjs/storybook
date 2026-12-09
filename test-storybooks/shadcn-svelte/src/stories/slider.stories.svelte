<script module lang="ts">
	import { Slider } from "$lib/components/ui/slider/index.js";
	import { Label } from "$lib/components/ui/label/index.js";
	import preview from "../../.storybook/preview";

	/** An input where the user selects a value from within a given range. */
	const { Story } = preview.meta({
		title: "Components/Slider",
		component: Slider,
	});
</script>

<script lang="ts">
	let value = $state(75);

	let valueRange = $state([25, 50]);

	let valueMultipleThumbs = $state([10, 20, 70]);

	let first = $state(50);
	let second = $state(25);

	let valueControlled = $state([0.3, 0.7]);

	let valueDisabled = $state(50);
</script>

<Story name="Demo" asChild>
	<Slider type="single" bind:value max={100} step={1} class="mx-auto w-full max-w-xs" />
</Story>

<!-- Use `type="multiple"` with an array of two values for a range slider. -->
<Story name="Range" asChild>
	<Slider
		type="multiple"
		bind:value={valueRange}
		max={100}
		step={5}
		class="mx-auto w-full max-w-xs"
	/>
</Story>

<!-- Use an array with multiple values for multiple thumbs. -->
<Story name="Multiple Thumbs" asChild>
	<Slider
		type="multiple"
		bind:value={valueMultipleThumbs}
		max={100}
		step={10}
		class="mx-auto w-full max-w-xs"
	/>
</Story>

<!-- Use `orientation="vertical"` for a vertical slider. -->
<Story name="Vertical" asChild>
	<div class="mx-auto flex w-full max-w-xs items-center justify-center gap-6">
		<Slider type="single" bind:value={first} max={100} step={1} orientation="vertical" class="h-40" />
		<Slider
			type="single"
			bind:value={second}
			max={100}
			step={1}
			orientation="vertical"
			class="h-40"
		/>
	</div>
</Story>

<Story name="Controlled" asChild>
	<div class="mx-auto grid w-full max-w-xs gap-3">
		<div class="flex items-center justify-between gap-2">
			<Label for="slider-demo-temperature">Temperature</Label>
			<span class="text-sm text-muted-foreground">{valueControlled.join(", ")}</span>
		</div>
		<Slider
			type="multiple"
			id="slider-demo-temperature"
			bind:value={valueControlled}
			min={0}
			max={1}
			step={0.1}
		/>
	</div>
</Story>

<!-- Use the `disabled` prop to disable the slider. -->
<Story name="Disabled" asChild>
	<Slider
		type="single"
		bind:value={valueDisabled}
		max={100}
		step={1}
		disabled
		class="mx-auto w-full max-w-xs"
	/>
</Story>
