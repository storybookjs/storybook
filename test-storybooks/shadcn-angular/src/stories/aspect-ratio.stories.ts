import { NgOptimizedImage } from '@angular/common';
import { HlmAspectRatio, HlmAspectRatioImports } from '@spartan-ng/helm/aspect-ratio';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays content within a desired ratio. */
const meta = preview.meta({
	title: 'Components/Aspect Ratio',
	component: HlmAspectRatio,
	decorators: [
		moduleMetadata({ imports: [HlmAspectRatioImports, NgOptimizedImage] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center justify-center h-72 w-full">
				<div [hlmAspectRatio]="16 / 9" class="w-full max-w-sm overflow-hidden">
					<img ngSrc="/assets/mountains.jpg" fill alt="Mountain views" class="rounded-lg object-cover" />
				</div>
			</div>
		`,
	}),
});

/**
 * A square aspect ratio component using the `[hlmAspectRatio]="1 / 1"` prop. This is useful for
 * displaying images in a square format.
 */
export const Square = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center justify-center h-72 w-full">
				<div [hlmAspectRatio]="1 / 1" class="w-full max-w-48 overflow-hidden">
					<img ngSrc="/assets/mountains.jpg" fill alt="Mountain views" class="rounded-lg object-cover" />
				</div>
			</div>
		`,
	}),
});

/**
 * A portrait aspect ratio component using the `[hlmAspectRatio]="9 / 16"` prop. This is useful for
 * displaying images in a portrait format.
 */
export const Portrait = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center justify-center h-72 w-full">
				<div [hlmAspectRatio]="9 / 16" class="w-full max-w-40 overflow-hidden">
					<img ngSrc="/assets/mountains.jpg" fill alt="Mountain views" class="rounded-lg object-cover" />
				</div>
			</div>
		`,
	}),
});
