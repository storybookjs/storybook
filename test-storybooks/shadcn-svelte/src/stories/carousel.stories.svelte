<script module lang="ts">
	import * as Card from "$lib/components/ui/card/index.js";
	import * as Carousel from "$lib/components/ui/carousel/index.js";
	import type { CarouselAPI } from "$lib/components/ui/carousel/context.js";
	import Autoplay from "embla-carousel-autoplay";
	import preview from "../../.storybook/preview";

	/** A carousel with motion and swipe built using Embla. */
	const { Story } = preview.meta({
		title: "Components/Carousel",
		component: Carousel.Root,
	});
</script>

<script lang="ts">
	let api = $state<CarouselAPI>();

	const count = $derived(api ? api.scrollSnapList().length : 0);
	let current = $state(0);

	$effect(() => {
		if (api) {
			current = api.selectedScrollSnap() + 1;
			api.on("select", () => {
				current = api!.selectedScrollSnap() + 1;
			});
		}
	});

	const plugin = Autoplay({ delay: 2000, stopOnInteraction: true });
</script>

<Story name="Demo" asChild>
	<Carousel.Root class="w-full max-w-[12rem] sm:max-w-xs">
		<Carousel.Content>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">1</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">2</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">3</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">4</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">5</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
		</Carousel.Content>
		<Carousel.Previous />
		<Carousel.Next />
	</Carousel.Root>
</Story>

<!-- To set the size of the items, you can use the `basis` utility class on the `<Carousel.Item />`. -->
<Story name="Sizes" asChild>
	<Carousel.Root
		opts={{
			align: "start",
		}}
		class="w-full max-w-[12rem] sm:max-w-xs md:max-w-sm"
	>
		<Carousel.Content>
			<Carousel.Item class="basis-1/2 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-3xl font-semibold">1</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-3xl font-semibold">2</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-3xl font-semibold">3</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-3xl font-semibold">4</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-3xl font-semibold">5</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
		</Carousel.Content>
		<Carousel.Previous />
		<Carousel.Next />
	</Carousel.Root>
</Story>

<!-- To set the spacing between the items, we use a `ps-[VALUE]` utility on the `<Carousel.Item />` and a negative `-ms-[VALUE]` on the `<Carousel.Content />`. -->
<Story name="Spacing" asChild>
	<Carousel.Root class="w-full max-w-[12rem] sm:max-w-xs md:max-w-sm">
		<Carousel.Content class="-ms-1">
			<Carousel.Item class="basis-1/2 ps-1 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-2xl font-semibold">1</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 ps-1 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-2xl font-semibold">2</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 ps-1 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-2xl font-semibold">3</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 ps-1 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-2xl font-semibold">4</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 ps-1 lg:basis-1/3">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-2xl font-semibold">5</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
		</Carousel.Content>
		<Carousel.Previous />
		<Carousel.Next />
	</Carousel.Root>
</Story>

<!-- Use the `orientation` prop to set the orientation of the carousel. -->
<Story name="Orientation" asChild>
	<Carousel.Root
		opts={{
			align: "start",
		}}
		orientation="vertical"
		class="w-full max-w-xs"
	>
		<Carousel.Content class="-mt-1 h-[270px]">
			<Carousel.Item class="basis-1/2 pt-1">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex items-center justify-center p-6">
							<span class="text-3xl font-semibold">1</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 pt-1">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex items-center justify-center p-6">
							<span class="text-3xl font-semibold">2</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 pt-1">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex items-center justify-center p-6">
							<span class="text-3xl font-semibold">3</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 pt-1">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex items-center justify-center p-6">
							<span class="text-3xl font-semibold">4</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item class="basis-1/2 pt-1">
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex items-center justify-center p-6">
							<span class="text-3xl font-semibold">5</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
		</Carousel.Content>
		<Carousel.Previous />
		<Carousel.Next />
	</Carousel.Root>
</Story>

<!-- Use reactive state and the `setApi` prop to get an instance of the carousel API. -->
<Story name="API" asChild>
	<div class="mx-auto max-w-[10rem] sm:max-w-xs">
		<Carousel.Root setApi={(emblaApi) => (api = emblaApi)} class="w-full max-w-xs">
			<Carousel.Content>
				<Carousel.Item>
					<Card.Root class="m-px">
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">1</span>
						</Card.Content>
					</Card.Root>
				</Carousel.Item>
				<Carousel.Item>
					<Card.Root class="m-px">
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">2</span>
						</Card.Content>
					</Card.Root>
				</Carousel.Item>
				<Carousel.Item>
					<Card.Root class="m-px">
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">3</span>
						</Card.Content>
					</Card.Root>
				</Carousel.Item>
				<Carousel.Item>
					<Card.Root class="m-px">
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">4</span>
						</Card.Content>
					</Card.Root>
				</Carousel.Item>
				<Carousel.Item>
					<Card.Root class="m-px">
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">5</span>
						</Card.Content>
					</Card.Root>
				</Carousel.Item>
			</Carousel.Content>
			<Carousel.Previous />
			<Carousel.Next />
		</Carousel.Root>
		<div class="py-2 text-center text-sm text-muted-foreground">
			Slide {current} of {count}
		</div>
	</div>
</Story>

<Story name="Plugins" asChild parameters={{ docs: { description: { story: "You can use the `plugins` prop to add plugins to the carousel.\n\n```svelte showLineNumbers {2,7-11}\n\u003cscript lang=\"ts\">\n  import Autoplay from \"embla-carousel-autoplay\";\n  import * as Carousel from \"$lib/components/ui/carousel/index.js\";\n\u003c/script>\n\n<Carousel.Root\n  plugins={[\n    Autoplay({\n      delay: 2000,\n    }),\n  ]}\n>\n  <!-- ... -->\n</Carousel.Root>\n```" } } }}>
	<Carousel.Root
		plugins={[plugin]}
		class="w-full max-w-[10rem] sm:max-w-xs"
		onmouseenter={plugin.stop}
		onmouseleave={plugin.reset}
	>
		<Carousel.Content>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">1</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">2</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">3</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">4</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
			<Carousel.Item>
				<div class="p-1">
					<Card.Root>
						<Card.Content class="flex aspect-square items-center justify-center p-6">
							<span class="text-4xl font-semibold">5</span>
						</Card.Content>
					</Card.Root>
				</div>
			</Carousel.Item>
		</Carousel.Content>
		<Carousel.Previous />
		<Carousel.Next />
	</Carousel.Root>
</Story>
