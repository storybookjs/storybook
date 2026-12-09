import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowUpRight, lucideBadgeCheck, lucideBookmark } from '@ng-icons/lucide';
import { HlmBadge, HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Makes a component look like a badge. */
const meta = preview.meta({
	title: 'Components/Badge',
	component: HlmBadge,
	decorators: [
		moduleMetadata({
			imports: [HlmBadgeImports, NgIcon, HlmSpinnerImports, RouterLink],
			providers: [provideIcons({ lucideArrowUpRight, lucideBadgeCheck, lucideBookmark })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full flex-wrap justify-center gap-2">
				<span hlmBadge>Badge</span>
				<span hlmBadge variant="secondary">Secondary</span>
				<span hlmBadge variant="destructive">Destructive</span>
				<span hlmBadge variant="outline">Outline</span>
			</div>
		`,
	}),
});

/** Use the `variant` prop to change the variant of the badge. */
export const Variants = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full flex-wrap justify-center gap-2">
				<span hlmBadge>Badge</span>
				<span hlmBadge variant="secondary">Secondary</span>
				<span hlmBadge variant="destructive">Destructive</span>
				<span hlmBadge variant="outline">Outline</span>
				<span hlmBadge variant="ghost">Ghost</span>
			</div>
		`,
	}),
});

/** You can render an icon inside the badge. */
export const WithIcon = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full flex-wrap justify-center gap-2">
				<span hlmBadge variant="secondary">
					<ng-icon name="lucideBadgeCheck" />
					Verified
				</span>
				<span hlmBadge variant="outline">
					Bookmark
					<ng-icon name="lucideBookmark" />
				</span>
			</div>
		`,
	}),
});

/** You can render a spinner inside the badge. */
export const WithSpinner = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full flex-wrap justify-center gap-2">
				<span hlmBadge variant="destructive">
					<hlm-spinner class="text-xs" />
					Deleting
				</span>
				<span hlmBadge variant="outline">
					Bookmark
					<hlm-spinner class="text-xs" />
				</span>
			</div>
		`,
	}),
});

export const Link = meta.story({
	render: () => ({
		template: `
			<div class="flex gap-2">
				<a hlmBadge routerLink=".">Angular Route</a>
				<a hlmBadge variant="secondary" href="https://www.spartan.ng" target="_blank" rel="noopener noreferrer">
					External Link
					<ng-icon name="lucideArrowUpRight" />
				</a>
			</div>
		`,
	}),
});

/**
 * You can customize the colors of a badge by adding custom classes such as `bg-blue-50` and
 * `text-blue-700` to the `hlmBadge` component.
 */
export const CustomColors = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full flex-wrap justify-center gap-2">
				<span hlmBadge class="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">Blue</span>
				<span hlmBadge class="bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300">Green</span>
				<span hlmBadge class="bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300">Sky</span>
				<span hlmBadge class="bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">Purple</span>
				<span hlmBadge class="bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300">Red</span>
			</div>
		`,
	}),
});
