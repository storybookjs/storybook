import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCarousel, HlmCarouselImports } from '@spartan-ng/helm/carousel';
import { moduleMetadata } from '@storybook/angular-vite';
import Autoplay from 'embla-carousel-autoplay';

import preview from '../../.storybook/preview';

/** A carousel with motion and swipe built using Embla. */
const meta = preview.meta({
	title: 'Components/Carousel',
	component: HlmCarousel,
	decorators: [
		moduleMetadata({ imports: [HlmCarouselImports, HlmCardImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			items: Array.from({ length: 5 }, (_, i) => i + 1),
		},
		template: `
			<div class="flex w-full items-center justify-center p-4">
				<hlm-carousel class="w-full max-w-48 sm:max-w-xs">
					<hlm-carousel-content>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">1</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">2</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">3</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">4</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">5</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
					</hlm-carousel-content>
					<button hlm-carousel-previous></button>
					<button hlm-carousel-next></button>
				</hlm-carousel>
			</div>
		`,
	}),
});

/**
 * The size of the items can be set by using the `basis` utility class on the `hlm-carousel-item` .
 */
export const Sizes = meta.story({
	render: () => ({
		props: {
			items: Array.from({ length: 5 }, (_, i) => i + 1),
		},
		template: `
			<div class="flex w-full items-center justify-center p-4">
				<hlm-carousel class="w-full max-w-48 sm:max-w-xs md:max-w-sm">
					<hlm-carousel-content>
						<hlm-carousel-item class="md:basis-1/2 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-3xl font-semibold">1</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="md:basis-1/2 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-3xl font-semibold">2</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="md:basis-1/2 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-3xl font-semibold">3</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="md:basis-1/2 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-3xl font-semibold">4</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="md:basis-1/2 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-3xl font-semibold">5</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
					</hlm-carousel-content>
					<button hlm-carousel-previous></button>
					<button hlm-carousel-next></button>
				</hlm-carousel>
			</div>
		`,
	}),
});

/**
 * The spacing between the items can be set by using a `pl-[VALUE]` utility on the
 * `hlm-carousel-item` and a negative `-ml-[VALUE]` on the `hlm-carousel-content` .
 */
export const Spacing = meta.story({
	render: () => ({
		props: {
			items: Array.from({ length: 5 }, (_, i) => i + 1),
		},
		template: `
			<div class="flex w-full items-center justify-center p-4">
				<hlm-carousel class="w-full max-w-48 sm:max-w-xs md:max-w-sm">
					<hlm-carousel-content class="-ml-1">
						<hlm-carousel-item class="basis-1/2 pl-1 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-2xl font-semibold">1</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pl-1 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-2xl font-semibold">2</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pl-1 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-2xl font-semibold">3</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pl-1 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-2xl font-semibold">4</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pl-1 lg:basis-1/3">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-2xl font-semibold">5</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
					</hlm-carousel-content>
					<button hlm-carousel-previous></button>
					<button hlm-carousel-next></button>
				</hlm-carousel>
			</div>
		`,
	}),
});

/** The `orientation` prop can be used to set the orientation of the carousel. */
export const Orientation = meta.story({
	render: () => ({
		props: {
			items: Array.from({ length: 5 }, (_, i) => i + 1),
		},
		template: `
			<div class="flex w-full items-center justify-center p-4">
				<hlm-carousel class="w-full max-w-xs" orientation="vertical">
					<hlm-carousel-content class="-mt-1 h-[270px]">
						<hlm-carousel-item class="basis-1/2 pt-1">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex items-center justify-center p-6">
										<span class="text-3xl font-semibold">1</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pt-1">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex items-center justify-center p-6">
										<span class="text-3xl font-semibold">2</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pt-1">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex items-center justify-center p-6">
										<span class="text-3xl font-semibold">3</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pt-1">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex items-center justify-center p-6">
										<span class="text-3xl font-semibold">4</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item class="basis-1/2 pt-1">
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex items-center justify-center p-6">
										<span class="text-3xl font-semibold">5</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
					</hlm-carousel-content>
					<button hlm-carousel-previous></button>
					<button hlm-carousel-next></button>
				</hlm-carousel>
			</div>
		`,
	}),
});

/** Use `hlm-carousel-slide-display` to display the current and total slides. */
export const SlideCount = meta.story({
	render: () => ({
		props: {
			items: Array.from({ length: 5 }, (_, i) => i + 1),
		},
		template: `
			<div class="flex w-full items-center justify-center p-4">
				<hlm-carousel class="w-full max-w-48 sm:max-w-xs">
					<hlm-carousel-content>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">1</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">2</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">3</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">4</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">5</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
					</hlm-carousel-content>
					<button hlm-carousel-previous></button>
					<button hlm-carousel-next></button>
					<hlm-carousel-slide-display class="mt-1 flex justify-end" />
				</hlm-carousel>
			</div>
		`,
	}),
});

/**
 * You can use the plugins `plugins` prop to add plugins to the carousel.
 *
 * See the [Embla Carousel docs](https://www.embla-carousel.com/api/plugins/) for more information
 * on using plugins.
 */
export const Plugins = meta.story({
	render: () => ({
		props: {
			items: Array.from({ length: 5 }, (_, i) => i + 1),
			plugins: [Autoplay({ delay: 3000 })],
		},
		template: `
			<div class="flex w-full items-center justify-center p-4">
				<hlm-carousel class="w-full max-w-48 sm:max-w-xs" [plugins]="plugins">
					<hlm-carousel-content>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">1</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">2</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">3</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">4</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
						<hlm-carousel-item>
							<div class="p-1">
								<section hlmCard>
									<p hlmCardContent class="flex aspect-square items-center justify-center p-6">
										<span class="text-4xl font-semibold">5</span>
									</p>
								</section>
							</div>
						</hlm-carousel-item>
					</hlm-carousel-content>
					<button hlm-carousel-previous></button>
					<button hlm-carousel-next></button>
				</hlm-carousel>
			</div>
		`,
	}),
});
