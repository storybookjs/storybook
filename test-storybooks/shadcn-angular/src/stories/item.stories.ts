import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideBadgeCheck,
	lucideChevronDown,
	lucideChevronRight,
	lucideExternalLink,
	lucideInbox,
	lucidePlus,
	lucideShieldAlert,
} from '@ng-icons/lucide';
import { HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmItem, HlmItemImports } from '@spartan-ng/helm/item';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A versatile component that you can use to display any content. */
const meta = preview.meta({
	title: 'Components/Item',
	component: HlmItem,
	decorators: [
		moduleMetadata({
			imports: [
				HlmItemImports,
				HlmButtonImports,
				NgIcon,
				HlmAvatarImports,
				RouterLink,
				HlmDropdownMenuImports,
			],
			providers: [
				provideIcons({ lucideBadgeCheck,
				lucideChevronDown,
				lucideChevronRight,
				lucideExternalLink,
				lucideInbox,
				lucidePlus,
				lucideShieldAlert }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-6">
				<hlm-item variant="outline">
					<hlm-item-content>
						<hlm-item-title>Basic Item</hlm-item-title>
						<p hlmItemDescription>A simple item with title and description.</p>
					</hlm-item-content>
					<hlm-item-actions>
						<button hlmBtn variant="outline" size="sm">Action</button>
					</hlm-item-actions>
				</hlm-item>
				<a hlmItem href="#" variant="outline" size="sm">
					<hlm-item-media>
						<ng-icon name="lucideBadgeCheck" class="text-[length:--spacing(5)]" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Your profile has been verified.</hlm-item-title>
					</hlm-item-content>
					<hlm-item-actions>
						<ng-icon name="lucideChevronRight" class="text-[length:--spacing(4)]" />
					</hlm-item-actions>
				</a>
			</div>
		`,
	}),
});

/** Use the `variant` prop to change the visual style of the item. */
export const Variants = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-6">
				<hlm-item>
					<hlm-item-media variant="icon">
						<ng-icon name="lucideInbox" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Default Variant</hlm-item-title>
						<p hlmItemDescription>Transparent background with no border.</p>
					</hlm-item-content>
				</hlm-item>
				<hlm-item variant="outline">
					<hlm-item-media variant="icon">
						<ng-icon name="lucideInbox" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Outline Variant</hlm-item-title>
						<p hlmItemDescription>Outlined style with a visible border.</p>
					</hlm-item-content>
				</hlm-item>
				<hlm-item variant="muted">
					<hlm-item-media variant="icon">
						<ng-icon name="lucideInbox" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Muted Variant</hlm-item-title>
						<p hlmItemDescription>Muted background for secondary content.</p>
					</hlm-item-content>
				</hlm-item>
			</div>
		`,
	}),
});

/**
 * Use the `size` prop to change the size of the item. Available sizes are `default` , `sm` , and
 * `xs` .
 */
export const Size = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-6">
				<hlm-item variant="outline">
					<hlm-item-media variant="icon">
						<ng-icon name="lucideInbox" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Default Size</hlm-item-title>
						<p hlmItemDescription>The standard size for most use cases.</p>
					</hlm-item-content>
				</hlm-item>
				<hlm-item variant="outline" size="sm">
					<hlm-item-media variant="icon">
						<ng-icon name="lucideInbox" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Small Size</hlm-item-title>
						<p hlmItemDescription>A compact size for dense layouts.</p>
					</hlm-item-content>
				</hlm-item>
				<hlm-item variant="outline" size="xs">
					<hlm-item-media variant="icon">
						<ng-icon name="lucideInbox" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Extra Small Size</hlm-item-title>
						<p hlmItemDescription>The most compact size available.</p>
					</hlm-item-content>
				</hlm-item>
			</div>
		`,
	}),
});

/** Use `hlm-item-media` with `variant="icon"` to display an icon. */
export const Icon = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-lg flex-col gap-6">
				<hlm-item variant="outline">
					<hlm-item-media variant="icon">
						<ng-icon name="lucideShieldAlert" />
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Security Alert</hlm-item-title>
						<p hlmItemDescription>New login detected from unknown device.</p>
					</hlm-item-content>
					<hlm-item-actions>
						<button hlmBtn size="sm" variant="outline">Review</button>
					</hlm-item-actions>
				</hlm-item>
			</div>
		`,
	}),
});

export const Avatar = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-lg flex-col gap-6">
				<hlm-item variant="outline">
					<hlm-item-media>
						<hlm-avatar class="size-10">
							<img hlmAvatarImage src="https://github.com/evilrabbit.png" alt="Evil Rabbit" />
							<span hlmAvatarFallback>ER</span>
						</hlm-avatar>
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>Evil Rabbit</hlm-item-title>
						<p hlmItemDescription>Last seen 5 months ago</p>
					</hlm-item-content>
					<hlm-item-actions>
						<button hlmBtn size="icon-sm" variant="outline" class="rounded-full" aria-label="Invite">
							<ng-icon name="lucidePlus" />
						</button>
					</hlm-item-actions>
				</hlm-item>

				<hlm-item variant="outline">
					<hlm-item-media>
						<div
							class="*:data-[slot=avatar]:ring-background flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:grayscale"
						>
							<hlm-avatar class="hidden sm:flex">
								<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="@spartan-ng" />
								<span hlmAvatarFallback>CN</span>
							</hlm-avatar>
							<hlm-avatar class="hidden sm:flex">
								<img hlmAvatarImage src="https://github.com/maxleiter.png" alt="@maxleiter" />
								<span hlmAvatarFallback>LR</span>
							</hlm-avatar>
							<hlm-avatar>
								<img hlmAvatarImage src="https://github.com/evilrabbit.png" alt="@evilrabbit" />
								<span hlmAvatarFallback>ER</span>
							</hlm-avatar>
						</div>
					</hlm-item-media>
					<hlm-item-content>
						<hlm-item-title>No Team Members</hlm-item-title>
						<p hlmItemDescription>Invite your team to collaborate on this project.</p>
					</hlm-item-content>
					<hlm-item-actions>
						<button hlmBtn size="sm" variant="outline">Invite</button>
					</hlm-item-actions>
				</hlm-item>
			</div>
		`,
	}),
});

/** Use `hlm-item-media` with `variant="image"` to display an image. */
export const Image = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-6">
				<hlm-item-group>
					<a hlmItem variant="outline" role="listitem" href="#">
						<hlm-item-media variant="image">
							<img
								src="https://avatar.vercel.sh/Midnight City Lights"
								alt="Midnight City Lights"
								width="32"
								height="32"
								class="object-cover grayscale"
							/>
						</hlm-item-media>

						<hlm-item-content>
							<hlm-item-title class="line-clamp-1">
								Midnight City Lights -
								<span class="text-muted-foreground">Electric Nights</span>
							</hlm-item-title>
							<p hlmItemDescription>Neon Dreams</p>
						</hlm-item-content>

						<hlm-item-content class="flex-none text-center">
							<p hlmItemDescription>3:45</p>
						</hlm-item-content>
					</a>
					<a hlmItem variant="outline" role="listitem" href="#">
						<hlm-item-media variant="image">
							<img
								src="https://avatar.vercel.sh/Coffee Shop Conversations"
								alt="Coffee Shop Conversations"
								width="32"
								height="32"
								class="object-cover grayscale"
							/>
						</hlm-item-media>

						<hlm-item-content>
							<hlm-item-title class="line-clamp-1">
								Coffee Shop Conversations -
								<span class="text-muted-foreground">Urban Stories</span>
							</hlm-item-title>
							<p hlmItemDescription>The Morning Brew</p>
						</hlm-item-content>

						<hlm-item-content class="flex-none text-center">
							<p hlmItemDescription>4:05</p>
						</hlm-item-content>
					</a>
					<a hlmItem variant="outline" role="listitem" href="#">
						<hlm-item-media variant="image">
							<img
								src="https://avatar.vercel.sh/Digital Rain"
								alt="Digital Rain"
								width="32"
								height="32"
								class="object-cover grayscale"
							/>
						</hlm-item-media>

						<hlm-item-content>
							<hlm-item-title class="line-clamp-1">
								Digital Rain -
								<span class="text-muted-foreground">Binary Beats</span>
							</hlm-item-title>
							<p hlmItemDescription>Cyber Symphony</p>
						</hlm-item-content>

						<hlm-item-content class="flex-none text-center">
							<p hlmItemDescription>3:30</p>
						</hlm-item-content>
					</a>
				</hlm-item-group>
			</div>
		`,
	}),
});

export const Group = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-6">
				<hlm-item-group>
					<hlm-item variant="outline">
						<hlm-item-media>
							<hlm-avatar>
								<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="spartan-ng" class="grayscale" />
								<span hlmAvatarFallback>{{ person.username.charAt(0).toUpperCase() }}</span>
							</hlm-avatar>
						</hlm-item-media>

						<hlm-item-content class="gap-1">
							<hlm-item-title>spartan-ng</hlm-item-title>
							<p hlmItemDescription>spartan@ng.com</p>
						</hlm-item-content>

						<hlm-item-actions>
							<button hlmBtn variant="ghost" size="icon" class="rounded-full">
								<ng-icon name="lucidePlus" />
							</button>
						</hlm-item-actions>
					</hlm-item>
					<hlm-item variant="outline">
						<hlm-item-media>
							<hlm-avatar>
								<img hlmAvatarImage src="https://github.com/maxleiter.png" alt="maxleiter" class="grayscale" />
								<span hlmAvatarFallback>{{ person.username.charAt(0).toUpperCase() }}</span>
							</hlm-avatar>
						</hlm-item-media>

						<hlm-item-content class="gap-1">
							<hlm-item-title>maxleiter</hlm-item-title>
							<p hlmItemDescription>maxleiter@vercel.com</p>
						</hlm-item-content>

						<hlm-item-actions>
							<button hlmBtn variant="ghost" size="icon" class="rounded-full">
								<ng-icon name="lucidePlus" />
							</button>
						</hlm-item-actions>
					</hlm-item>
					<hlm-item variant="outline">
						<hlm-item-media>
							<hlm-avatar>
								<img hlmAvatarImage src="https://github.com/evilrabbit.png" alt="evilrabbit" class="grayscale" />
								<span hlmAvatarFallback>{{ person.username.charAt(0).toUpperCase() }}</span>
							</hlm-avatar>
						</hlm-item-media>

						<hlm-item-content class="gap-1">
							<hlm-item-title>evilrabbit</hlm-item-title>
							<p hlmItemDescription>evilrabbit@vercel.com</p>
						</hlm-item-content>

						<hlm-item-actions>
							<button hlmBtn variant="ghost" size="icon" class="rounded-full">
								<ng-icon name="lucidePlus" />
							</button>
						</hlm-item-actions>
					</hlm-item>
				</hlm-item-group>
			</div>
		`,
	}),
});

export const Header = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-xl flex-col gap-6">
				<hlm-item-group class="grid grid-cols-3 gap-4">
					<hlm-item variant="outline">
						<hlm-item-header>
							<img
								src="https://images.unsplash.com/photo-1650804068570-7fb2e3dbf888?q=80&amp;w=640&amp;auto=format&amp;fit=crop"
								alt="v0-1.5-sm"
								width="128"
								height="128"
								class="aspect-square w-full rounded-sm object-cover"
							/>
						</hlm-item-header>
						<hlm-item-content>
							<hlm-item-title>v0-1.5-sm</hlm-item-title>
							<p hlmItemDescription>Everyday tasks and UI generation.</p>
						</hlm-item-content>
					</hlm-item>
					<hlm-item variant="outline">
						<hlm-item-header>
							<img
								src="https://images.unsplash.com/photo-1610280777472-54133d004c8c?q=80&amp;w=640&amp;auto=format&amp;fit=crop"
								alt="v0-1.5-lg"
								width="128"
								height="128"
								class="aspect-square w-full rounded-sm object-cover"
							/>
						</hlm-item-header>
						<hlm-item-content>
							<hlm-item-title>v0-1.5-lg</hlm-item-title>
							<p hlmItemDescription>Advanced thinking or reasoning.</p>
						</hlm-item-content>
					</hlm-item>
					<hlm-item variant="outline">
						<hlm-item-header>
							<img
								src="https://images.unsplash.com/photo-1602146057681-08560aee8cde?q=80&amp;w=640&amp;auto=format&amp;fit=crop"
								alt="v0-2.0-mini"
								width="128"
								height="128"
								class="aspect-square w-full rounded-sm object-cover"
							/>
						</hlm-item-header>
						<hlm-item-content>
							<hlm-item-title>v0-2.0-mini</hlm-item-title>
							<p hlmItemDescription>Open Source model for everyone.</p>
						</hlm-item-content>
					</hlm-item>
				</hlm-item-group>
			</div>
		`,
	}),
});

/**
 * To render an item as a link, use a `anchor` element. The hover and focus states will be applied
 * to the anchor element.
 */
export const Link = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-md flex-col gap-6">
				<a hlmItem routerLink=".">
					<hlm-item-content>
						<hlm-item-title>Visit our documentation</hlm-item-title>
						<p hlmItemDescription>Learn how to get started with our components.</p>
					</hlm-item-content>
					<hlm-item-actions>
						<ng-icon name="lucideChevronRight" class="text-[length:--spacing(4)]" />
					</hlm-item-actions>
				</a>
				<a hlmItem variant="outline" href="#" target="_blank" rel="noopener noreferrer">
					<hlm-item-content>
						<hlm-item-title>External resource</hlm-item-title>
						<p hlmItemDescription>Opens in a new tab with security attributes.</p>
					</hlm-item-content>
					<hlm-item-actions>
						<ng-icon name="lucideExternalLink" class="text-[length:--spacing(4)]" />
					</hlm-item-actions>
				</a>
			</div>
		`,
	}),
});

export const Dropdown = meta.story({
	render: () => ({
		template: `
			<div class="flex min-h-64 w-full max-w-md flex-col items-center gap-6">
				<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="people" align="end">
					Select
					<ng-icon name="lucideChevronDown" />
				</button>

				<ng-template #people>
					<hlm-dropdown-menu class="w-48">
						<hlm-dropdown-menu-item class="p-0">
							<hlm-item size="xs" class="w-full p-2">
								<hlm-item-media>
									<hlm-avatar class="size-6.5">
										<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="spartan-ng" class="grayscale" />
										<span hlmAvatarFallback>
											{{ person.username.charAt(0).toUpperCase() }}
										</span>
									</hlm-avatar>
								</hlm-item-media>
								<hlm-item-content class="gap-0">
									<hlm-item-title>spartan-ng</hlm-item-title>
									<p hlmItemDescription class="leading-none">spartan@ng.com</p>
								</hlm-item-content>
							</hlm-item>
						</hlm-dropdown-menu-item>
						<hlm-dropdown-menu-item class="p-0">
							<hlm-item size="xs" class="w-full p-2">
								<hlm-item-media>
									<hlm-avatar class="size-6.5">
										<img hlmAvatarImage src="https://github.com/maxleiter.png" alt="maxleiter" class="grayscale" />
										<span hlmAvatarFallback>
											{{ person.username.charAt(0).toUpperCase() }}
										</span>
									</hlm-avatar>
								</hlm-item-media>
								<hlm-item-content class="gap-0">
									<hlm-item-title>maxleiter</hlm-item-title>
									<p hlmItemDescription class="leading-none">maxleiter@vercel.com</p>
								</hlm-item-content>
							</hlm-item>
						</hlm-dropdown-menu-item>
						<hlm-dropdown-menu-item class="p-0">
							<hlm-item size="xs" class="w-full p-2">
								<hlm-item-media>
									<hlm-avatar class="size-6.5">
										<img hlmAvatarImage src="https://github.com/evilrabbit.png" alt="evilrabbit" class="grayscale" />
										<span hlmAvatarFallback>
											{{ person.username.charAt(0).toUpperCase() }}
										</span>
									</hlm-avatar>
								</hlm-item-media>
								<hlm-item-content class="gap-0">
									<hlm-item-title>evilrabbit</hlm-item-title>
									<p hlmItemDescription class="leading-none">evilrabbit@vercel.com</p>
								</hlm-item-content>
							</hlm-item>
						</hlm-dropdown-menu-item>
					</hlm-dropdown-menu>
				</ng-template>
			</div>
		`,
	}),
});
