<script module lang="ts">
	import * as Popover from "$lib/components/ui/popover/index.js";
	import { buttonVariants } from "$lib/components/ui/button/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Label } from "$lib/components/ui/label/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import preview from "../../.storybook/preview";

	/** Displays rich content in a portal, triggered by a button. */
	const { Story } = preview.meta({
		title: "Components/Popover",
		component: Popover.Root,
	});
</script>

<Story name="Demo" asChild>
	<Popover.Root>
		<Popover.Trigger class={buttonVariants({ variant: "outline" })}>Open popover</Popover.Trigger>
		<Popover.Content class="w-80">
			<div class="grid gap-4">
				<div class="space-y-2">
					<h4 class="leading-none font-medium">Dimensions</h4>
					<p class="text-sm text-muted-foreground">Set the dimensions for the layer.</p>
				</div>
				<div class="grid gap-2">
					<div class="grid grid-cols-3 items-center gap-4">
						<Label for="width">Width</Label>
						<Input id="width" value="100%" class="col-span-2 h-8" />
					</div>
					<div class="grid grid-cols-3 items-center gap-4">
						<Label for="maxWidth">Max. width</Label>
						<Input id="maxWidth" value="300px" class="col-span-2 h-8" />
					</div>
					<div class="grid grid-cols-3 items-center gap-4">
						<Label for="height">Height</Label>
						<Input id="height" value="25px" class="col-span-2 h-8" />
					</div>
					<div class="grid grid-cols-3 items-center gap-4">
						<Label for="maxHeight">Max. height</Label>
						<Input id="maxHeight" value="none" class="col-span-2 h-8" />
					</div>
				</div>
			</div>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- A simple popover with a header, title, and description. -->
<Story name="Basic" asChild>
	<Popover.Root>
		<Popover.Trigger class={buttonVariants({ variant: "outline", class: "w-fit" })}
			>Open Popover</Popover.Trigger
		>
		<Popover.Content align="start">
			<Popover.Header>
				<Popover.Title>Dimensions</Popover.Title>
				<Popover.Description>Set the dimensions for the layer.</Popover.Description>
			</Popover.Header>
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- Use the `align` prop on `Popover.Content` to control the horizontal alignment. -->
<Story name="Align" asChild>
	<div class="flex gap-6">
		<Popover.Root>
			<Popover.Trigger
				class={buttonVariants({ variant: "outline", size: "sm", class: "capitalize" })}
			>
				start
			</Popover.Trigger>
			<Popover.Content align="start" class="w-40">Aligned to start</Popover.Content>
		</Popover.Root>
		<Popover.Root>
			<Popover.Trigger
				class={buttonVariants({ variant: "outline", size: "sm", class: "capitalize" })}
			>
				center
			</Popover.Trigger>
			<Popover.Content align="center" class="w-40">Aligned to center</Popover.Content>
		</Popover.Root>
		<Popover.Root>
			<Popover.Trigger
				class={buttonVariants({ variant: "outline", size: "sm", class: "capitalize" })}
			>
				end
			</Popover.Trigger>
			<Popover.Content align="end" class="w-40">Aligned to end</Popover.Content>
		</Popover.Root>
	</div>
</Story>

<!-- A popover with form fields inside. -->
<Story name="With Form" asChild>
	<Popover.Root>
		<Popover.Trigger class={buttonVariants({ variant: "outline" })}>Open Popover</Popover.Trigger>
		<Popover.Content class="w-64" align="start">
			<Popover.Header>
				<Popover.Title>Dimensions</Popover.Title>
				<Popover.Description>Set the dimensions for the layer.</Popover.Description>
			</Popover.Header>
			<Field.Group class="gap-4">
				<Field.Field orientation="horizontal">
					<Field.Label for="width" class="w-1/2">Width</Field.Label>
					<Input id="width" value="100%" />
				</Field.Field>
				<Field.Field orientation="horizontal">
					<Field.Label for="height" class="w-1/2">Height</Field.Label>
					<Input id="height" value="25px" />
				</Field.Field>
			</Field.Group>
		</Popover.Content>
	</Popover.Root>
</Story>
