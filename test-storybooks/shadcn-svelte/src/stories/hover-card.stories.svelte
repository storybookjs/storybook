<script module lang="ts">
	import * as HoverCard from "$lib/components/ui/hover-card/index.js";
	import { buttonVariants } from "$lib/components/ui/button/index.js";
	import { cn } from "$lib/utils.js";
	import preview from "../../.storybook/preview";

	/** For sighted users to preview content available behind a link. */
	const { Story } = preview.meta({
		title: "Components/Hover Card",
		component: HoverCard.Root,
	});
</script>

<Story name="Demo" asChild>
	<HoverCard.Root openDelay={10} closeDelay={100}>
		<HoverCard.Trigger class={buttonVariants({ variant: "link" })}>Hover Here</HoverCard.Trigger>
		<HoverCard.Content class="flex w-64 flex-col gap-0.5">
			<div class="font-semibold">@sveltejs</div>
			<div>Cybernetically enhanced web apps – created and maintained by @vercel.</div>
			<div class="mt-1 text-xs text-muted-foreground">Joined December 2021</div>
		</HoverCard.Content>
	</HoverCard.Root>
</Story>

<Story name="Basic" asChild>
	<HoverCard.Root openDelay={10} closeDelay={100}>
		<HoverCard.Trigger class={buttonVariants({ variant: "link" })}>Hover Here</HoverCard.Trigger>
		<HoverCard.Content class="flex w-64 flex-col gap-0.5">
			<div class="font-semibold">@sveltejs</div>
			<div>Cybernetically enhanced web apps – created and maintained by @vercel.</div>
			<div class="mt-1 text-xs text-muted-foreground">Joined December 2021</div>
		</HoverCard.Content>
	</HoverCard.Root>
</Story>

<Story name="Sides" asChild>
	<div class="flex flex-wrap justify-center gap-2">
		<HoverCard.Root openDelay={100} closeDelay={100}>
			<HoverCard.Trigger class={cn(buttonVariants({ variant: "outline" }), "capitalize")}>
				left
			</HoverCard.Trigger>
			<HoverCard.Content side="left">
				<div class="flex flex-col gap-1">
					<h4 class="font-medium">Hover Card</h4>
					<p>This hover card appears on the left side of the trigger.</p>
				</div>
			</HoverCard.Content>
		</HoverCard.Root>
		<HoverCard.Root openDelay={100} closeDelay={100}>
			<HoverCard.Trigger class={cn(buttonVariants({ variant: "outline" }), "capitalize")}>
				top
			</HoverCard.Trigger>
			<HoverCard.Content side="top">
				<div class="flex flex-col gap-1">
					<h4 class="font-medium">Hover Card</h4>
					<p>This hover card appears on the top side of the trigger.</p>
				</div>
			</HoverCard.Content>
		</HoverCard.Root>
		<HoverCard.Root openDelay={100} closeDelay={100}>
			<HoverCard.Trigger class={cn(buttonVariants({ variant: "outline" }), "capitalize")}>
				bottom
			</HoverCard.Trigger>
			<HoverCard.Content side="bottom">
				<div class="flex flex-col gap-1">
					<h4 class="font-medium">Hover Card</h4>
					<p>This hover card appears on the bottom side of the trigger.</p>
				</div>
			</HoverCard.Content>
		</HoverCard.Root>
		<HoverCard.Root openDelay={100} closeDelay={100}>
			<HoverCard.Trigger class={cn(buttonVariants({ variant: "outline" }), "capitalize")}>
				right
			</HoverCard.Trigger>
			<HoverCard.Content side="right">
				<div class="flex flex-col gap-1">
					<h4 class="font-medium">Hover Card</h4>
					<p>This hover card appears on the right side of the trigger.</p>
				</div>
			</HoverCard.Content>
		</HoverCard.Root>
	</div>
</Story>
