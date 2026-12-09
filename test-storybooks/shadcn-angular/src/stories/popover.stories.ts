import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmPopover, HlmPopoverImports } from '@spartan-ng/helm/popover';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays rich content in a portal, triggered by a button. */
const meta = preview.meta({
	title: 'Components/Popover',
	component: HlmPopover,
	decorators: [
		moduleMetadata({
			imports: [HlmPopoverImports, HlmButtonImports, HlmLabelImports, HlmInputImports],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-popover sideOffset="5">
				<button hlmPopoverTrigger hlmBtn variant="outline">Open Popover</button>
				<hlm-popover-content class="grid w-80 gap-4" *hlmPopoverPortal="let ctx">
					<div class="space-y-2">
						<h4 class="leading-none font-medium">Dimensions</h4>
						<p class="text-muted-foreground text-sm">Set the dimensions for the layer.</p>
					</div>
					<div class="grid gap-2">
						<div class="grid grid-cols-3 items-center gap-4">
							<label hlmLabel for="width">Width</label>
							<input hlmInput id="width" [defaultValue]="'100%'" class="col-span-2 h-8" />
						</div>
						<div class="grid grid-cols-3 items-center gap-4">
							<label hlmLabel for="maxWidth">Max. width</label>
							<input hlmInput id="maxWidth" [defaultValue]="'300px'" class="col-span-2 h-8" />
						</div>
						<div class="grid grid-cols-3 items-center gap-4">
							<label hlmLabel for="height">Height</label>
							<input hlmInput id="height" [defaultValue]="'25px'" class="col-span-2 h-8" />
						</div>
						<div class="grid grid-cols-3 items-center gap-4">
							<label hlmLabel for="maxHeight">Max. height</label>
							<input hlmInput id="maxHeight" [defaultValue]="'none'" class="col-span-2 h-8" />
						</div>
					</div>
				</hlm-popover-content>
			</hlm-popover>
		`,
	}),
});

export const Basic = meta.story({
	render: () => ({
		template: `
			<hlm-popover sideOffset="5" align="start">
				<button hlmPopoverTrigger hlmBtn variant="outline">Open Popover</button>
				<hlm-popover-content *hlmPopoverPortal="let ctx">
					<hlm-popover-header>
						<div hlmPopoverTitle>Dimensions</div>
						<p hlmPopoverDescription>Set the dimensions for the layer.</p>
					</hlm-popover-header>
				</hlm-popover-content>
			</hlm-popover>
		`,
	}),
});

export const Align = meta.story({
	render: () => ({
		template: `
			<div class="flex gap-6">
				<hlm-popover sideOffset="5" align="start">
					<button hlmPopoverTrigger hlmBtn variant="outline">Start</button>
					<hlm-popover-content class="w-40" *hlmPopoverPortal="let ctx">Aligned to start</hlm-popover-content>
				</hlm-popover>
				<hlm-popover sideOffset="5" align="center">
					<button hlmPopoverTrigger hlmBtn variant="outline">Center</button>
					<hlm-popover-content class="w-40" *hlmPopoverPortal="let ctx">Aligned to center</hlm-popover-content>
				</hlm-popover>
				<hlm-popover sideOffset="5" align="end">
					<button hlmPopoverTrigger hlmBtn variant="outline">End</button>
					<hlm-popover-content class="w-40" *hlmPopoverPortal="let ctx">Aligned to end</hlm-popover-content>
				</hlm-popover>
			</div>
		`,
	}),
});
