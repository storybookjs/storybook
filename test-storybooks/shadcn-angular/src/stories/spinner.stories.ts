import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowUp, lucideLoader } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmEmptyImports } from '@spartan-ng/helm/empty';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmItemImports } from '@spartan-ng/helm/item';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { HlmSpinner, HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Shows a Loading spinner to indicate that the app is busy or the page is still loading. */
const meta = preview.meta({
	title: 'Components/Spinner',
	component: HlmSpinner,
	decorators: [
		moduleMetadata({
			imports: [
				HlmSpinnerImports,
				HlmItemImports,
				HlmButtonImports,
				HlmBadgeImports,
				HlmInputGroupImports,
				NgIcon,
				HlmEmptyImports,
				HlmProgressImports,
			],
			providers: [provideIcons({ lucideArrowUp, lucideLoader })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-xs flex-col gap-4 [--radius:1rem]">
				<div hlmItem variant="muted">
					<hlm-item-media>
						<hlm-spinner />
					</hlm-item-media>
					<hlm-item-content>
						<div hlmItemTitle class="line-clamp-1">Processing payment...</div>
					</hlm-item-content>
					<hlm-item-content>
						<span class="text-sm tabular-nums">$100.00</span>
					</hlm-item-content>
				</div>
			</div>
		`,
	}),
});

/**
 * You can replace the default spinner icon with any other icon by editing the `HlmSpinner`
 * component.
 *
 * If you only need to change the icon once, set the icon input to your desired icon
 * `icon="lucideLoader"` and add `provideIcons({ lucideLoader })` to load your custom icon.
 */
export const CustomIcon = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center">
				<hlm-spinner icon="lucideLoader" />
			</div>
		`,
	}),
});

export const Size = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center gap-6">
				<hlm-spinner class="text-xs" />
				<hlm-spinner class="text-base" />
				<hlm-spinner class="text-2xl" />
				<hlm-spinner class="text-[2rem]" />
			</div>
		`,
	}),
});

export const Color = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center gap-6">
				<hlm-spinner class="text-2xl text-red-500" />
				<hlm-spinner class="text-2xl text-green-500" />
				<hlm-spinner class="text-2xl text-blue-500" />
				<hlm-spinner class="text-2xl text-yellow-500" />
				<hlm-spinner class="text-2xl text-purple-500" />
			</div>
		`,
	}),
});

export const Button = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col items-center gap-4">
				<button hlmBtn size="sm" disabled>
					<hlm-spinner />
					Loading...
				</button>
				<button hlmBtn variant="outline" size="sm" disabled>
					<hlm-spinner />
					Please wait
				</button>
				<button hlmBtn variant="secondary" size="sm" disabled>
					<hlm-spinner />
					Processing
				</button>
			</div>
		`,
	}),
});

export const Badge = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center gap-4 [--radius:1.2rem]">
				<span hlmBadge>
					<hlm-spinner class="text-xs" />
					Syncing
				</span>
				<span hlmBadge variant="secondary">
					<hlm-spinner class="text-xs" />
					Updating
				</span>
				<span hlmBadge variant="outline">
					<hlm-spinner class="text-xs" />
					Processing
				</span>
			</div>
		`,
	}),
});

/** Input Group can have spinners inside `HlmInputGroupAddon` */
export const InputGroup = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-4">
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Send a message..." disabled />
					<hlm-input-group-addon align="inline-end">
						<hlm-spinner />
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<textarea hlmInputGroupTextarea placeholder="Send a message..." disabled></textarea>
					<hlm-input-group-addon align="block-end">
						<hlm-spinner />
						Validating...
						<button class="ml-auto" hlmInputGroupButton variant="default">
							<ng-icon name="lucideArrowUp" />
							<span class="sr-only">Send</span>
						</button>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

export const Empty = meta.story({
	render: () => ({
		template: `
			<hlm-empty>
				<hlm-empty-header>
					<hlm-empty-media variant="icon">
						<hlm-spinner />
					</hlm-empty-media>
					<div hlmEmptyTitle>Processing your request</div>
					<div hlmEmptyDescription>Please wait while we process your request. Do not refresh the page.</div>
				</hlm-empty-header>
				<hlm-empty-content>
					<button hlmBtn variant="outline" size="sm">Cancel</button>
				</hlm-empty-content>
			</hlm-empty>
		`,
	}),
});

/** Use the spinner inside `HlmItemMedia` to indicate a loading state. */
export const Item = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-4 [--radius:1rem]">
				<div hlmItem variant="outline">
					<hlm-item-media variant="icon">
						<hlm-spinner />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Downloading...</hlm-item-title>
						<p hlmItemDescription>129 MB / 1000 MB</p>
					</hlm-item-content>
					<hlm-item-actions class="hidden sm:flex">
						<button hlmBtn variant="outline" size="sm">Cancel</button>
					</hlm-item-actions>
					<hlm-item-footer>
						<hlm-progress value="75">
							<hlm-progress-indicator />
						</hlm-progress>
					</hlm-item-footer>
				</div>
			</div>
		`,
	}),
});
