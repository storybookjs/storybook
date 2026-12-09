<script module lang="ts">
	import { onMount } from "svelte";
	import { Progress } from "$lib/components/ui/progress/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import { Slider } from "$lib/components/ui/slider/index.js";
	import preview from "../../.storybook/preview";

	/** Displays an indicator showing the completion progress of a task, typically displayed as a progress bar. */
	const { Story } = preview.meta({
		title: "Components/Progress",
		component: Progress,
	});
</script>

<script lang="ts">
	let value = $state(13);

	onMount(() => {
		const timer = setTimeout(() => (value = 66), 500);
		return () => clearTimeout(timer);
	});

	let valueControlled = $state(50);
</script>

<Story name="Demo" asChild>
	<Progress {value} max={100} class="w-[60%]" />
</Story>

<!-- Use a `Field` component to add a label to the progress bar. -->
<Story name="Label" asChild>
	<Field.Field class="w-full max-w-sm">
		<Field.Label for="progress-upload" class="w-full">
			<span>Upload progress</span>
			<span class="ml-auto font-normal text-muted-foreground tabular-nums">56%</span>
		</Field.Label>
		<Progress value={56} id="progress-upload" />
	</Field.Field>
</Story>

<!-- A progress bar that can be controlled by a slider. -->
<Story name="Controlled" asChild>
	<div class="flex w-full max-w-sm flex-col gap-4">
		<Progress value={valueControlled} />
		<Slider type="single" bind:value={valueControlled} min={0} max={100} step={1} />
	</div>
</Story>
