import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowUp, lucideArrowUpRight, lucideCircleFadingArrowUp, lucideGitBranch } from '@ng-icons/lucide';
import { HlmButton, HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays a callout for user attention. */
const meta = preview.meta({
	title: 'Components/Button',
	component: HlmButton,
	decorators: [
		moduleMetadata({
			imports: [HlmButtonImports, NgIcon, HlmSpinnerImports],
			providers: [
				provideIcons({ lucideArrowUp,
				lucideArrowUpRight,
				lucideCircleFadingArrowUp,
				lucideGitBranch }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap items-center gap-2 md:flex-row">
				<button hlmBtn variant="outline">Button</button>
				<button hlmBtn size="icon" variant="outline">
					<ng-icon name="lucideArrowUp" />
				</button>
			</div>
		`,
	}),
});

export const Size = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col items-start gap-8 sm:flex-row">
				<div class="flex items-start gap-2">
					<button hlmBtn size="xs" variant="outline">Extra Small</button>
					<button hlmBtn size="icon-xs" aria-label="Submit" variant="outline">
						<ng-icon name="lucideArrowUpRight" />
					</button>
				</div>
				<div class="flex items-start gap-2">
					<button hlmBtn size="sm" variant="outline">Small</button>
					<button hlmBtn size="icon-sm" aria-label="Submit" variant="outline">
						<ng-icon name="lucideArrowUpRight" />
					</button>
				</div>
				<div class="flex items-start gap-2">
					<button hlmBtn variant="outline">Default</button>
					<button hlmBtn size="icon" aria-label="Submit" variant="outline">
						<ng-icon name="lucideArrowUpRight" />
					</button>
				</div>
				<div class="flex items-start gap-2">
					<button hlmBtn variant="outline" size="lg">Large</button>
					<button hlmBtn size="icon-lg" aria-label="Submit" variant="outline">
						<ng-icon name="lucideArrowUpRight" />
					</button>
				</div>
			</div>
		`,
	}),
});

export const Default = meta.story({
	render: () => ({
		template: `
			<button hlmBtn>Button</button>
		`,
	}),
});

export const Outline = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline">Outline</button>
		`,
	}),
});

export const Secondary = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="secondary">Secondary</button>
		`,
	}),
});

export const Ghost = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="ghost">Ghost</button>
		`,
	}),
});

export const Destructive = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="destructive">Destructive</button>
		`,
	}),
});

export const Link = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="link">Link</button>
		`,
	}),
});

export const Icon = meta.story({
	render: () => ({
		template: `
			<button hlmBtn size="icon" variant="outline">
				<ng-icon name="lucideCircleFadingArrowUp" />
			</button>
		`,
	}),
});

/**
 * Remember to add the `data-icon="inline-start"` or `data-icon="inline-end"` attribute to the icon
 * for the correct spacing.
 */
export const WithIcon = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap items-center gap-2 md:flex-row">
				<button hlmBtn variant="outline" size="sm">
					<ng-icon name="lucideGitBranch" />
					New Branch
				</button>
			</div>
		`,
	}),
});

/** Use the `rounded-full` class to make the button rounded. */
export const Rounded = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline" size="icon" class="rounded-full"><ng-icon name="lucideArrowUp" /></button>
		`,
	}),
});

/**
 * Render a `hlm-spinner` component inside the button to show a loading state. Remember to add the
 * `data-icon="inline-start"` or `data-icon="inline-end"` attribute to the spinner for the correct
 * spacing.
 */
export const Spinner = meta.story({
	render: () => ({
		template: `
			<div class="flex gap-2">
				<button hlmBtn variant="outline" disabled>
					<hlm-spinner data-icon="inline-start" />
					Generating
				</button>
				<button hlmBtn variant="secondary" disabled>
					Downloading
					<hlm-spinner data-icon="inline-start" />
				</button>
			</div>
		`,
	}),
});

export const AsAnchor = meta.story({
	render: () => ({
		template: `
			<a hlmBtn target="_blank" variant="link" href="https://github.com/spartan-ng/spartan">Star on GitHub</a>
		`,
	}),
});
