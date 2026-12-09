import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBold, lucideBookmark, lucideItalic } from '@ng-icons/lucide';
import { HlmToggle, HlmToggleImports } from '@spartan-ng/helm/toggle';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A two-state button that can be either on or off. */
const meta = preview.meta({
	title: 'Components/Toggle',
	component: HlmToggle,
	decorators: [
		moduleMetadata({
			imports: [HlmToggleImports, NgIcon],
			providers: [provideIcons({ lucideBold, lucideBookmark, lucideItalic })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<button
				hlmToggle
				size="sm"
				variant="outline"
				aria-label="Toggle bookmark"
				class="data-[state=on]:*:[ng-icon]:*:[svg]:fill-foreground data-[state=on]:bg-transparent"
			>
				<ng-icon name="lucideBookmark" />
				Bookmark
			</button>
		`,
	}),
});

export const Outline = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap items-center gap-2">
				<button hlmToggle variant="outline" aria-label="Toggle Italic">
					<ng-icon name="lucideItalic" />
					Italic
				</button>
				<button hlmToggle variant="outline" aria-label="Toggle Bold">
					<ng-icon name="lucideBold" />
					Bold
				</button>
			</div>
		`,
	}),
});

export const WithText = meta.story({
	render: () => ({
		template: `
			<button hlmToggle aria-label="Toggle italic">
				<ng-icon name="lucideItalic" />
				Italic
			</button>
		`,
	}),
});

export const Size = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap items-center gap-2">
				<button hlmToggle variant="outline" size="sm" aria-label="Toggle small">Small</button>
				<button hlmToggle variant="outline" aria-label="Toggle default">Default</button>
				<button hlmToggle variant="outline" size="lg" aria-label="Toggle large">Large</button>
			</div>
		`,
	}),
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap items-center gap-2">
				<button hlmToggle aria-label="Toggle disabled" disabled>Disabled</button>
				<button hlmToggle variant="outline" aria-label="Toggle disabled outline" disabled>Disabled</button>
			</div>
		`,
	}),
});
