import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronsUpDown, lucideMaximize, lucideMinimize } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCollapsible, HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInput } from '@spartan-ng/helm/input';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** An interactive component which expands/collapses a panel. */
const meta = preview.meta({
	title: 'Components/Collapsible',
	component: HlmCollapsible,
	decorators: [
		moduleMetadata({
			imports: [
				HlmCollapsibleImports,
				HlmButtonImports,
				NgIcon,
				HlmCardImports,
				HlmFieldImports,
				HlmInput,
			],
			providers: [provideIcons({ lucideChevronsUpDown, lucideMaximize, lucideMinimize })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-collapsible class="flex w-[350px] flex-col gap-2">
				<div class="flex items-center justify-between gap-4 px-4">
					<h4 class="text-sm font-semibold">Order #4189</h4>
					<button hlmCollapsibleTrigger hlmBtn variant="ghost" size="icon" class="size-8">
						<ng-icon name="lucideChevronsUpDown" />
						<span class="sr-only">Toggle</span>
					</button>
				</div>
				<div class="flex items-center justify-between rounded-md border px-4 py-2 text-sm">
					<span class="text-muted-foreground">Status</span>
					<span class="font-medium">Shipped</span>
				</div>
				<hlm-collapsible-content class="flex flex-col gap-2">
					<div class="rounded-md border px-4 py-2 text-sm">
						<p class="font-medium">Shipping address</p>
						<p class="text-muted-foreground">100 Market St, San Francisco</p>
					</div>
					<div class="rounded-md border px-4 py-2 text-sm">
						<p class="font-medium">Items</p>
						<p class="text-muted-foreground">2x Studio Headphones</p>
					</div>
				</hlm-collapsible-content>
			</hlm-collapsible>
		`,
	}),
});

/**
 * You can use the `data-state` and Tailwind classes to control the animation of the collapsible.
 */
export const Animated = meta.story({
	render: () => ({
		template: `
			<hlm-collapsible class="flex w-[350px] flex-col gap-2">
				<div class="flex items-center justify-between gap-4 px-4">
					<h4 class="text-sm font-semibold">&#64;peduarte starred 3 repositories</h4>
					<button hlmCollapsibleTrigger hlmBtn variant="ghost" size="icon" class="size-8">
						<ng-icon name="lucideChevronsUpDown" />
						<span class="sr-only">Toggle</span>
					</button>
				</div>
				<div class="rounded-md border px-4 py-2 font-mono text-sm">&#64;radix-ui/primitives</div>
				<hlm-collapsible-content
					class="flex origin-top flex-col gap-2 transition-all ease-out data-[state=closed]:flex data-[state=closed]:-translate-y-1 data-[state=closed]:scale-80 data-[state=closed]:opacity-0"
				>
					<div class="rounded-md border px-4 py-2 font-mono text-sm">&#64;radix-ui/colors</div>
					<div class="rounded-md border px-4 py-2 font-mono text-sm">&#64;stitches/react</div>
				</hlm-collapsible-content>
			</hlm-collapsible>
		`,
	}),
});

export const SettingsPanel = meta.story({
	render: () => ({
		template: `
			<div class="mx-auto w-full max-w-xs">
				<hlm-card size="sm">
					<hlm-card-header>
						<div hlmCardTitle>Radius</div>
						<p hlmCardDescription>Set the corner radius of the element.</p>
					</hlm-card-header>
					<div hlmCardContent>
						<hlm-collapsible #collapsible="brnCollapsible" class="flex items-start gap-2">
							<hlm-field-group class="grid w-full grid-cols-2 gap-2">
								<hlm-field>
									<label hlmFieldLabel for="radius-x" class="sr-only">Radius X</label>
									<input hlmInput id="radius-x" placeholder="0" value="0" />
								</hlm-field>
								<hlm-field>
									<label hlmFieldLabel for="radius-y" class="sr-only">Radius Y</label>
									<input hlmInput id="radius-y" placeholder="0" value="0" />
								</hlm-field>
								<hlm-collapsible-content class="col-span-full grid grid-cols-subgrid gap-2">
									<hlm-field>
										<label hlmFieldLabel for="radius-bottom-left" class="sr-only">Radius Bottom Left</label>
										<input hlmInput id="radius-bottom-left" placeholder="0" value="0" />
									</hlm-field>
									<hlm-field>
										<label hlmFieldLabel for="radius-bottom-right" class="sr-only">Radius Bottom Right</label>
										<input hlmInput id="radius-bottom-right" placeholder="0" value="0" />
									</hlm-field>
								</hlm-collapsible-content>
							</hlm-field-group>
							<button hlmCollapsibleTrigger hlmBtn variant="outline" size="icon">
								<ng-icon [name]="collapsible.expanded() ? 'lucideMinimize' : 'lucideMaximize'" />
								<span class="sr-only">Toggle</span>
							</button>
						</hlm-collapsible>
					</div>
				</hlm-card>
			</div>
		`,
	}),
});
