<script module lang="ts">
	import * as Sheet from "$lib/components/ui/sheet/index.js";
	import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Label } from "$lib/components/ui/label/index.js";
	import preview from "../../.storybook/preview";

	/** Extends the Dialog component to display content that complements the main content of the screen. */
	const { Story } = preview.meta({
		title: "Components/Sheet",
		component: Sheet.Root,
	});
</script>

<Story name="Demo" asChild>
	<Sheet.Root>
		<Sheet.Trigger class={buttonVariants({ variant: "outline" })}>Open</Sheet.Trigger>
		<Sheet.Content side="right">
			<Sheet.Header>
				<Sheet.Title>Edit profile</Sheet.Title>
				<Sheet.Description>
					Make changes to your profile here. Click save when you're done.
				</Sheet.Description>
			</Sheet.Header>
			<div class="grid flex-1 auto-rows-min gap-6 px-4">
				<div class="grid gap-3">
					<Label for="sheet-demo-name">Name</Label>
					<Input id="sheet-demo-name" value="Pedro Duarte" />
				</div>
				<div class="grid gap-3">
					<Label for="sheet-demo-username">Username</Label>
					<Input id="sheet-demo-username" value="@peduarte" />
				</div>
			</div>
			<Sheet.Footer>
				<Button type="submit">Save changes</Button>
				<Sheet.Close class={buttonVariants({ variant: "outline" })}>Close</Sheet.Close>
			</Sheet.Footer>
		</Sheet.Content>
	</Sheet.Root>
</Story>

<!-- Use the `side` prop on `Sheet.Content` to set the edge of the screen where the sheet appears. Values are `top`, `right`, `bottom`, or `left`. -->
<Story name="Side" asChild>
	<div class="flex flex-wrap gap-2">
		<Sheet.Root>
			<Sheet.Trigger class={buttonVariants({ variant: "outline", class: "capitalize" })}>
				top
			</Sheet.Trigger>
			<Sheet.Content
				side="top"
				class="data-[side=bottom]:max-h-[50vh] data-[side=top]:max-h-[50vh]"
			>
				<Sheet.Header>
					<Sheet.Title>Edit profile</Sheet.Title>
					<Sheet.Description>
						Make changes to your profile here. Click save when you're done.
					</Sheet.Description>
				</Sheet.Header>
				<div class="no-scrollbar overflow-y-auto px-4">
					{#each { length: 10 } as _, index (index)}
						<p class="mb-2 leading-relaxed">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor
							incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
							exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure
							dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.
							Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
					{/each}
				</div>
				<Sheet.Footer>
					<Button type="submit">Save changes</Button>
					<Sheet.Close class={buttonVariants({ variant: "outline" })}>Cancel</Sheet.Close>
				</Sheet.Footer>
			</Sheet.Content>
		</Sheet.Root>
		<Sheet.Root>
			<Sheet.Trigger class={buttonVariants({ variant: "outline", class: "capitalize" })}>
				right
			</Sheet.Trigger>
			<Sheet.Content
				side="right"
				class="data-[side=bottom]:max-h-[50vh] data-[side=top]:max-h-[50vh]"
			>
				<Sheet.Header>
					<Sheet.Title>Edit profile</Sheet.Title>
					<Sheet.Description>
						Make changes to your profile here. Click save when you're done.
					</Sheet.Description>
				</Sheet.Header>
				<div class="no-scrollbar overflow-y-auto px-4">
					{#each { length: 10 } as _, index (index)}
						<p class="mb-2 leading-relaxed">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor
							incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
							exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure
							dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.
							Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
					{/each}
				</div>
				<Sheet.Footer>
					<Button type="submit">Save changes</Button>
					<Sheet.Close class={buttonVariants({ variant: "outline" })}>Cancel</Sheet.Close>
				</Sheet.Footer>
			</Sheet.Content>
		</Sheet.Root>
		<Sheet.Root>
			<Sheet.Trigger class={buttonVariants({ variant: "outline", class: "capitalize" })}>
				bottom
			</Sheet.Trigger>
			<Sheet.Content
				side="bottom"
				class="data-[side=bottom]:max-h-[50vh] data-[side=top]:max-h-[50vh]"
			>
				<Sheet.Header>
					<Sheet.Title>Edit profile</Sheet.Title>
					<Sheet.Description>
						Make changes to your profile here. Click save when you're done.
					</Sheet.Description>
				</Sheet.Header>
				<div class="no-scrollbar overflow-y-auto px-4">
					{#each { length: 10 } as _, index (index)}
						<p class="mb-2 leading-relaxed">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor
							incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
							exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure
							dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.
							Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
					{/each}
				</div>
				<Sheet.Footer>
					<Button type="submit">Save changes</Button>
					<Sheet.Close class={buttonVariants({ variant: "outline" })}>Cancel</Sheet.Close>
				</Sheet.Footer>
			</Sheet.Content>
		</Sheet.Root>
		<Sheet.Root>
			<Sheet.Trigger class={buttonVariants({ variant: "outline", class: "capitalize" })}>
				left
			</Sheet.Trigger>
			<Sheet.Content
				side="left"
				class="data-[side=bottom]:max-h-[50vh] data-[side=top]:max-h-[50vh]"
			>
				<Sheet.Header>
					<Sheet.Title>Edit profile</Sheet.Title>
					<Sheet.Description>
						Make changes to your profile here. Click save when you're done.
					</Sheet.Description>
				</Sheet.Header>
				<div class="no-scrollbar overflow-y-auto px-4">
					{#each { length: 10 } as _, index (index)}
						<p class="mb-2 leading-relaxed">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor
							incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
							exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure
							dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.
							Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
					{/each}
				</div>
				<Sheet.Footer>
					<Button type="submit">Save changes</Button>
					<Sheet.Close class={buttonVariants({ variant: "outline" })}>Cancel</Sheet.Close>
				</Sheet.Footer>
			</Sheet.Content>
		</Sheet.Root>
	</div>
</Story>

<!-- Use `showCloseButton={false}` on `Sheet.Content` to hide the close button. -->
<Story name="No Close Button" asChild>
	<Sheet.Root>
		<Sheet.Trigger class={buttonVariants({ variant: "outline" })}>Open Sheet</Sheet.Trigger>
		<Sheet.Content showCloseButton={false}>
			<Sheet.Header>
				<Sheet.Title>No Close Button</Sheet.Title>
				<Sheet.Description>
					This sheet doesn't have a close button in the top-right corner. Click outside to close.
				</Sheet.Description>
			</Sheet.Header>
		</Sheet.Content>
	</Sheet.Root>
</Story>
