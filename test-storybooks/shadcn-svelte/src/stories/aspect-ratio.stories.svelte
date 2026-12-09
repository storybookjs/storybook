<script module lang="ts">
	import { AspectRatio } from "$lib/components/ui/aspect-ratio/index.js";
	import preview from "../../.storybook/preview";

	/** Displays content within a desired ratio. */
	const { Story } = preview.meta({
		title: "Components/Aspect Ratio",
		component: AspectRatio,
	});
</script>

<Story name="Demo" asChild>
	<div class="w-full max-w-sm">
		<AspectRatio ratio={16 / 9} class="rounded-lg bg-muted">
			<img
				src="https://avatar.vercel.sh/shadcn1"
				alt="Placeholder"
				class="size-full rounded-lg object-cover grayscale dark:brightness-20"
			/>
		</AspectRatio>
	</div>
</Story>

<!-- A square aspect ratio component using the `ratio={1 / 1}` prop. This is useful for displaying images in a square format. -->
<Story name="Square" asChild>
	<div class="w-full max-w-[12rem]">
		<AspectRatio ratio={1 / 1} class="rounded-lg bg-muted">
			<img
				src="https://avatar.vercel.sh/shadcn1"
				alt="Placeholder"
				class="size-full rounded-lg object-cover grayscale dark:brightness-20"
			/>
		</AspectRatio>
	</div>
</Story>

<!-- A portrait aspect ratio component using the `ratio={9 / 16}` prop. This is useful for displaying images in a portrait format. -->
<Story name="Portrait" asChild>
	<div class="w-full max-w-[10rem]">
		<AspectRatio ratio={9 / 16} class="rounded-lg bg-muted">
			<img
				src="https://avatar.vercel.sh/shadcn1"
				alt="Placeholder"
				class="size-full rounded-lg object-cover grayscale dark:brightness-20"
			/>
		</AspectRatio>
	</div>
</Story>
