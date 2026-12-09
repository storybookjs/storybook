import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendar } from '@ng-icons/lucide';
import { HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmHoverCard, HlmHoverCardImports } from '@spartan-ng/helm/hover-card';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** For sighted users to preview content available behind a link. */
const meta = preview.meta({
	title: 'Components/Hover Card',
	component: HlmHoverCard,
	decorators: [
		moduleMetadata({
			imports: [HlmHoverCardImports, HlmButtonImports, HlmAvatarImports, NgIcon],
			providers: [provideIcons({ lucideCalendar })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-hover-card>
				<button hlmBtn variant="link" hlmHoverCardTrigger>&#64;analogjs</button>
				<hlm-hover-card-content *hlmHoverCardPortal class="w-80">
					<div class="flex justify-between space-x-4">
						<hlm-avatar size="sm" id="avatar-small">
							<img src="https://analogjs.org/img/logos/analog-logo.svg" alt="AnalogLogo" hlmAvatarImage />
							<span class="bg-red-600 text-red-800" hlmAvatarFallback>AN</span>
						</hlm-avatar>
						<div class="space-y-1">
							<h4 class="text-sm font-semibold">&#64;analogjs</h4>
							<p class="text-sm">The Angular meta-framework – build Angular applications faster.</p>
							<div class="flex items-center pt-2">
								<ng-icon name="lucideCalendar" class="mr-2 opacity-70" />
								<span class="text-muted-foreground text-xs">Joined December 2021</span>
							</div>
						</div>
					</div>
				</hlm-hover-card-content>
			</hlm-hover-card>
		`,
	}),
});

export const Sides = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap justify-center gap-2">
				<hlm-hover-card>
					<button
						hlmBtn
						variant="outline"
						class="capitalize"
						hlmHoverCardTrigger
						align="left"
						showDelay="100"
						hideDelay="100"
					>
						left
					</button>
					<hlm-hover-card-content *hlmHoverCardPortal>
						<div class="flex flex-col gap-1">
							<h4 class="font-medium">Hover Card</h4>
							<p>This hover card appears on the left side of the trigger.</p>
						</div>
					</hlm-hover-card-content>
				</hlm-hover-card>
				<hlm-hover-card>
					<button
						hlmBtn
						variant="outline"
						class="capitalize"
						hlmHoverCardTrigger
						align="top"
						showDelay="100"
						hideDelay="100"
					>
						top
					</button>
					<hlm-hover-card-content *hlmHoverCardPortal>
						<div class="flex flex-col gap-1">
							<h4 class="font-medium">Hover Card</h4>
							<p>This hover card appears on the top side of the trigger.</p>
						</div>
					</hlm-hover-card-content>
				</hlm-hover-card>
				<hlm-hover-card>
					<button
						hlmBtn
						variant="outline"
						class="capitalize"
						hlmHoverCardTrigger
						align="bottom"
						showDelay="100"
						hideDelay="100"
					>
						bottom
					</button>
					<hlm-hover-card-content *hlmHoverCardPortal>
						<div class="flex flex-col gap-1">
							<h4 class="font-medium">Hover Card</h4>
							<p>This hover card appears on the bottom side of the trigger.</p>
						</div>
					</hlm-hover-card-content>
				</hlm-hover-card>
				<hlm-hover-card>
					<button
						hlmBtn
						variant="outline"
						class="capitalize"
						hlmHoverCardTrigger
						align="right"
						showDelay="100"
						hideDelay="100"
					>
						right
					</button>
					<hlm-hover-card-content *hlmHoverCardPortal>
						<div class="flex flex-col gap-1">
							<h4 class="font-medium">Hover Card</h4>
							<p>This hover card appears on the right side of the trigger.</p>
						</div>
					</hlm-hover-card-content>
				</hlm-hover-card>
			</div>
		`,
	}),
});
