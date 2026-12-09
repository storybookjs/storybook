import { NgOptimizedImage } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import { HlmAvatar, HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** An image element with a fallback for representing the user. */
const meta = preview.meta({
	title: 'Components/Avatar',
	component: HlmAvatar,
	decorators: [
		moduleMetadata({
			imports: [HlmAvatarImports, NgOptimizedImage, NgIcon, HlmDropdownMenuImports, HlmButtonImports],
			providers: [provideIcons({ lucidePlus })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-row flex-wrap items-center gap-6 md:gap-12">
				<hlm-avatar>
					<img
						hlmAvatarImage
						src="/assets/avatar.png"
						alt="spartan logo. Resembling a spartanic shield"
						class="grayscale"
					/>
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img
						hlmAvatarImage
						src="/assets/avatar.png"
						alt="spartan logo. Resembling a spartanic shield"
						class="grayscale"
					/>
					<span hlmAvatarFallback>RG</span>
					<hlm-avatar-badge class="bg-red-600 dark:bg-red-800" />
				</hlm-avatar>
				<hlm-avatar-group class="grayscale">
					<hlm-avatar>
						<img hlmAvatarImage src="/assets/avatar.png" alt="spartan logo. Resembling a spartanic shield" />
						<span hlmAvatarFallback>RG</span>
					</hlm-avatar>
					<hlm-avatar>
						<img hlmAvatarImage src="/assets/avatar.png" alt="spartan logo. Resembling a spartanic shield" />
						<span hlmAvatarFallback>RG</span>
					</hlm-avatar>
					<hlm-avatar>
						<img hlmAvatarImage src="/assets/avatar.png" alt="spartan logo. Resembling a spartanic shield" />
						<span hlmAvatarFallback>RG</span>
					</hlm-avatar>
					<hlm-avatar-group-count>+3</hlm-avatar-group-count>
				</hlm-avatar-group>
			</div>
		`,
	}),
});

/** A basic avatar component with an image and a fallback. */
export const Basic = meta.story({
	render: () => ({
		template: `
			<hlm-avatar>
				<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
				<span hlmAvatarFallback>RG</span>
			</hlm-avatar>
		`,
	}),
});

/**
 * The avatar image is rendered immediately and hidden until it loads, so Angular's
 * `NgOptimizedImage` directive works with `ngSrc` as well as a regular `src` . The image is only
 * visually hidden, not removed from the layout, so native lazy loading still loads it when it
 * enters the viewport. Use `fill` to let the image fill the avatar.
 */
export const NgOptimizedImage = meta.story({
	name: 'NgOptimizedImage',
	render: () => ({
		template: `
			<hlm-avatar>
				<img hlmAvatarImage ngSrc="/assets/avatar.png" fill alt="@spartan-ui logo" class="grayscale" />
				<span hlmAvatarFallback>RG</span>
			</hlm-avatar>
		`,
	}),
});

/**
 * Use the `hlm-avatar-badge` component to add a badge to the avatar. The badge is positioned at
 * the bottom right of the avatar.
 */
export const Badge = meta.story({
	render: () => ({
		template: `
			<hlm-avatar>
				<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" />
				<span hlmAvatarFallback>RG</span>
				<hlm-avatar-badge class="bg-red-600 dark:bg-red-800" />
			</hlm-avatar>
		`,
	}),
});

/** You can also use an icon inside `hlm-avatar-badge` . */
export const BadgeIcon = meta.story({
	render: () => ({
		template: `
			<hlm-avatar class="grayscale">
				<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" />
				<span hlmAvatarFallback>RG</span>
				<hlm-avatar-badge>
					<ng-icon name="lucidePlus" />
				</hlm-avatar-badge>
			</hlm-avatar>
		`,
	}),
});

/** Use the `hlm-avatar-group` component to add a group of avatars. */
export const AvatarGroup = meta.story({
	render: () => ({
		template: `
			<hlm-avatar-group class="grayscale">
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
			</hlm-avatar-group>
		`,
	}),
});

/** Use `hlm-avatar-group-count` to add a count to the group. */
export const AvatarGroupCount = meta.story({
	render: () => ({
		template: `
			<hlm-avatar-group class="grayscale">
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar-group-count>+3</hlm-avatar-group-count>
			</hlm-avatar-group>
		`,
	}),
});

/** You can also use an icon inside `hlm-avatar-group-count` */
export const AvatarGroupIcon = meta.story({
	render: () => ({
		template: `
			<hlm-avatar-group class="grayscale">
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar-group-count>
					<ng-icon name="lucidePlus" />
				</hlm-avatar-group-count>
			</hlm-avatar-group>
		`,
	}),
});

/** Use the `size` prop to change the size of the avatar. */
export const Sizes = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap items-center gap-2 grayscale">
				<hlm-avatar size="sm">
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
				<hlm-avatar size="lg">
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" class="grayscale" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
			</div>
		`,
	}),
});

/** You can use the `hlm-avatar` component as trigger for a dropdown menu. */
export const Dropdown = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="ghost" size="icon" class="rounded-full" [hlmDropdownMenuTrigger]="menu">
				<hlm-avatar>
					<img hlmAvatarImage src="/assets/avatar.png" alt="@spartan-ui logo" />
					<span hlmAvatarFallback>RG</span>
				</hlm-avatar>
			</button>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Profile</button>
						<button hlmDropdownMenuItem>Billing</button>
						<button hlmDropdownMenuItem>Settings</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem variant="destructive">Log out</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});
