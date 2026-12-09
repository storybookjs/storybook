import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTooltip, HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A popup that displays information related to an element when the element receives keyboard focus
 * or the mouse hovers over it.
 */
const meta = preview.meta({
	title: 'Components/Tooltip',
	component: HlmTooltip,
	decorators: [
		moduleMetadata({
			imports: [HlmTooltipImports, HlmButtonImports, NgIcon],
			providers: [provideIcons({ lucidePlus })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<button hlmTooltip="Add to library" hlmBtn variant="outline">Default</button>
		`,
	}),
});

export const Simple = meta.story({
	render: () => ({
		template: `
			<button [hlmTooltip]="'Simple tooltip'" hlmBtn variant="outline">Simple</button>
		`,
	}),
});

/**
 * Provide `provideBrnTooltipGroup` on a wrapping component so that once one tooltip opens, the
 * others in the group open instantly until the skip-delay window elapses.
 */
export const Group = meta.story({
	render: () => ({
		template: `
			<div class="flex gap-2">
				<button [hlmTooltip]="'Save'" hlmBtn variant="outline">Save</button>
				<button [hlmTooltip]="'Copy'" hlmBtn variant="outline">Copy</button>
				<button [hlmTooltip]="'Paste'" hlmBtn variant="outline">Paste</button>
			</div>
		`,
	}),
});

export const Positions = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col space-y-2">
				<button type="button" hlmBtn variant="outline" hlmTooltip="Tooltip content" position="top">Top</button>

				<div class="flex space-x-2">
					<button type="button" hlmBtn variant="outline" hlmTooltip="Tooltip content" position="left">Left</button>
					<button type="button" hlmBtn variant="outline" hlmTooltip="Tooltip content" position="right">Right</button>
				</div>

				<button type="button" hlmBtn variant="outline" hlmTooltip="Tooltip content" position="bottom">Bottom</button>
			</div>
		`,
	}),
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<button [hlmTooltip]="'Simple tooltip'" [tooltipDisabled]="true" hlmBtn variant="outline">Simple</button>
		`,
	}),
});

export const DisabledButtonWithTooltip = meta.story({
	name: 'Disabled Button with Tooltip',
	render: () => ({
		template: `
			<div hlmTooltip="Simple tooltip">
				<button hlmBtn variant="outline" disabled>Disabled Button</button>
			</div>
		`,
	}),
});

export const Template = meta.story({
	render: () => ({
		template: `
			<button [hlmTooltip]="tooltip" hlmBtn variant="outline">Simple</button>

			<ng-template #tooltip>
				<span class="flex items-center">
					Add to library
					<ng-icon class="ml-2 text-sm" name="lucidePlus" />
				</span>
			</ng-template>
		`,
	}),
});
