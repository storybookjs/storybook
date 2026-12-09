<script module lang="ts">
	import { ScrollArea } from "$lib/components/ui/scroll-area/index.js";
	import { Separator } from "$lib/components/ui/separator/index.js";
	import preview from "../../.storybook/preview";

	/** Augments native scroll functionality for custom, cross-browser styling. */
	const { Story } = preview.meta({
		title: "Components/Scroll Area",
		component: ScrollArea,
	});
</script>

<script lang="ts">
	const tags = Array.from({ length: 50 }).map((_, i, a) => `v1.2.0-beta.${a.length - i}`);
</script>

<Story name="Demo" asChild>
	<ScrollArea class="h-72 w-48 rounded-md border">
		<div class="p-4">
			<h4 class="mb-4 text-sm leading-none font-medium">Tags</h4>
			{#each tags as tag (tag)}
				<div class="text-sm">
					{tag}
				</div>
				<Separator class="my-2" />
			{/each}
		</div>
	</ScrollArea>
</Story>

<!-- Use `orientation="horizontal"` for horizontal scrolling. -->
<Story name="Horizontal" asChild>
	<ScrollArea class="w-96 rounded-md border whitespace-nowrap" orientation="horizontal">
		<div class="flex w-max space-x-4 p-4">
			<figure class="shrink-0">
				<div class="overflow-hidden rounded-md">
					<img
						src="https://images.unsplash.com/photo-1465869185982-5a1a7522cbcb?auto=format&fit=crop&w=300&q=80"
						alt="Photo by Ornella Binni"
						class="aspect-[3/4] h-fit w-fit object-cover"
						width={300}
						height={400}
					/>
				</div>
				<figcaption class="pt-2 text-xs text-muted-foreground">
					Photo by
					<span class="font-semibold text-foreground">
						Ornella Binni
					</span>
				</figcaption>
			</figure>
			<figure class="shrink-0">
				<div class="overflow-hidden rounded-md">
					<img
						src="https://images.unsplash.com/photo-1548516173-3cabfa4607e9?auto=format&fit=crop&w=300&q=80"
						alt="Photo by Tom Byrom"
						class="aspect-[3/4] h-fit w-fit object-cover"
						width={300}
						height={400}
					/>
				</div>
				<figcaption class="pt-2 text-xs text-muted-foreground">
					Photo by
					<span class="font-semibold text-foreground">
						Tom Byrom
					</span>
				</figcaption>
			</figure>
			<figure class="shrink-0">
				<div class="overflow-hidden rounded-md">
					<img
						src="https://images.unsplash.com/photo-1494337480532-3725c85fd2ab?auto=format&fit=crop&w=300&q=80"
						alt="Photo by Vladimir Malyavko"
						class="aspect-[3/4] h-fit w-fit object-cover"
						width={300}
						height={400}
					/>
				</div>
				<figcaption class="pt-2 text-xs text-muted-foreground">
					Photo by
					<span class="font-semibold text-foreground">
						Vladimir Malyavko
					</span>
				</figcaption>
			</figure>
		</div>
	</ScrollArea>
</Story>
