import { signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideClipboardPaste,
	lucideCopy,
	lucidePencil,
	lucideScissors,
	lucideShare,
	lucideTrash,
} from '@ng-icons/lucide';
import { HlmContextMenuImports, HlmContextMenuTrigger } from '@spartan-ng/helm/context-menu';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays a menu of actions triggered by a right click. */
const meta = preview.meta({
	title: 'Components/Context Menu',
	component: HlmContextMenuTrigger,
	decorators: [
		moduleMetadata({
			imports: [HlmDropdownMenuImports, HlmContextMenuImports, NgIcon],
			providers: [
				provideIcons({ lucideClipboardPaste,
				lucideCopy,
				lucidePencil,
				lucideScissors,
				lucideShare,
				lucideTrash }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div
				[hlmContextMenuTrigger]="menu"
				align="start"
				side="right"
				class="flex aspect-video w-full min-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click here</span>
				<span class="hidden pointer-coarse:inline-block">Long press here</span>
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-64">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							Back
							<hlm-dropdown-menu-shortcut>⌘[</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem disabled>
							Forward
							<hlm-dropdown-menu-shortcut>⌘]</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Reload
							<hlm-dropdown-menu-shortcut>⌘R</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem [hlmDropdownMenuSubTrigger]="moreTools" align="start" side="right">
							More Tools
							<hlm-dropdown-menu-item-sub-indicator />
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuCheckbox checked>
							Show Bookmarks Bar
							<hlm-dropdown-menu-checkbox-indicator />
						</button>
						<button hlmDropdownMenuCheckbox>
							Show full URLs
							<hlm-dropdown-menu-checkbox-indicator />
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>People</hlm-dropdown-menu-label>
						<button hlmDropdownMenuRadio checked>
							<hlm-dropdown-menu-radio-indicator />
							Pedro Duarte
						</button>
						<button hlmDropdownMenuRadio>
							<hlm-dropdown-menu-radio-indicator />
							Colm Tuite
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>

			<ng-template #moreTools>
				<hlm-dropdown-menu-sub class="w-44">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Save Page...</button>
						<button hlmDropdownMenuItem>Create Shortcut...</button>
						<button hlmDropdownMenuItem>Name Window...</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Developer Tools</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem variant="destructive">Delete</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu-sub>
			</ng-template>
		`,
	}),
});

export const Basic = meta.story({
	render: () => ({
		template: `
			<div
				[hlmContextMenuTrigger]="menu"
				align="start"
				side="right"
				class="flex aspect-video w-full min-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click here</span>
				<span class="hidden pointer-coarse:inline-block">Long press here</span>
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Back</button>
						<button hlmDropdownMenuItem disabled>Forward</button>
						<button hlmDropdownMenuItem>Reload</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Submenu = meta.story({
	render: () => ({
		template: `
			<div
				[hlmContextMenuTrigger]="menu"
				align="start"
				side="right"
				class="flex aspect-video w-full min-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click here</span>
				<span class="hidden pointer-coarse:inline-block">Long press here</span>
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Copy</button>
						<button hlmDropdownMenuItem disabled>Cut</button>
						<button hlmDropdownMenuItem [hlmDropdownMenuSubTrigger]="moreTools" align="start" side="right">
							More Tools
							<hlm-dropdown-menu-item-sub-indicator />
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>

			<ng-template #moreTools>
				<hlm-dropdown-menu-sub class="w-44">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Save Page...</button>
						<button hlmDropdownMenuItem>Create Shortcut...</button>
						<button hlmDropdownMenuItem>Name Window...</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Developer Tools</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem variant="destructive">Delete</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu-sub>
			</ng-template>
		`,
	}),
});

export const Shortcuts = meta.story({
	render: () => ({
		template: `
			<div
				[hlmContextMenuTrigger]="menu"
				align="start"
				side="right"
				class="flex aspect-video w-full min-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click here</span>
				<span class="hidden pointer-coarse:inline-block">Long press here</span>
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							Back
							<hlm-dropdown-menu-shortcut>⌘[</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem disabled>
							Forward
							<hlm-dropdown-menu-shortcut>⌘]</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Reload
							<hlm-dropdown-menu-shortcut>⌘R</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							Save
							<hlm-dropdown-menu-shortcut>⌘S</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Save As...
							<hlm-dropdown-menu-shortcut>⇧⌘S</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Icons = meta.story({
	render: () => ({
		template: `
			<div
				[hlmContextMenuTrigger]="menu"
				align="start"
				side="right"
				class="flex aspect-video w-full min-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click here</span>
				<span class="hidden pointer-coarse:inline-block">Long press here</span>
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideCopy" />
							Copy
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideScissors" />
							Cut
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideClipboardPaste" />
							Paste
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem variant="destructive">
							<ng-icon name="lucideTrash" />
							Delete
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Destructive = meta.story({
	render: () => ({
		template: `
			<div
				[hlmContextMenuTrigger]="menu"
				align="start"
				side="right"
				class="flex aspect-video w-full min-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click here</span>
				<span class="hidden pointer-coarse:inline-block">Long press here</span>
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucidePencil" />
							Edit
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideShare" />
							Share
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem variant="destructive">
							<ng-icon name="lucideTrash" />
							Delete
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Sides = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm grid-cols-2 gap-4">
				<div
					[hlmContextMenuTrigger]="menu"
					align="start"
					side="top"
					class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
				>
					<span class="hidden pointer-fine:inline-block">Right click (top)</span>
					<span class="hidden pointer-coarse:inline-block">Long press (top)</span>
				</div>
				<div
					[hlmContextMenuTrigger]="menu"
					align="start"
					side="right"
					class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
				>
					<span class="hidden pointer-fine:inline-block">Right click (right)</span>
					<span class="hidden pointer-coarse:inline-block">Long press (right)</span>
				</div>
				<div
					[hlmContextMenuTrigger]="menu"
					align="start"
					side="bottom"
					class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
				>
					<span class="hidden pointer-fine:inline-block">Right click (bottom)</span>
					<span class="hidden pointer-coarse:inline-block">Long press (bottom)</span>
				</div>
				<div
					[hlmContextMenuTrigger]="menu"
					align="start"
					side="left"
					class="flex aspect-video w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
				>
					<span class="hidden pointer-fine:inline-block">Right click (left)</span>
					<span class="hidden pointer-coarse:inline-block">Long press (left)</span>
				</div>
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Back</button>
						<button hlmDropdownMenuItem disabled>Forward</button>
						<button hlmDropdownMenuItem>Reload</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Stateful = meta.story({
	render: () => ({
		props: {
			_pastedContent: signal('Unsaved Changes'),
		},
		template: `
			<div
				align="start"
				side="right"
				[hlmContextMenuTriggerData]="{ $implicit: { data: 'Changes Saved' } }"
				[hlmContextMenuTrigger]="menu"
				class="flex aspect-video w-full min-w-xs items-center justify-center rounded-xl border border-dashed text-sm"
			>
				<span class="hidden pointer-fine:inline-block">Right click here</span>
				<span class="hidden pointer-coarse:inline-block">Long press here</span>
			</div>
			<div class="mt-2 text-center font-mono text-xs">{{ _pastedContent() }}</div>

			<ng-template #menu let-ctx>
				<hlm-dropdown-menu class="w-64">
					<hlm-dropdown-menu-group>
						<button (click)="_pastedContent.set(ctx.data)" inset hlmDropdownMenuItem>
							Save
							<hlm-dropdown-menu-shortcut>⌘S</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
					<button (click)="_pastedContent.set('Unsaved Changes')" inset hlmDropdownMenuItem>
						Back
						<hlm-dropdown-menu-shortcut>⌘[</hlm-dropdown-menu-shortcut>
					</button>

					<button disabled inset hlmDropdownMenuItem>
						Forward
						<hlm-dropdown-menu-shortcut>⌘]</hlm-dropdown-menu-shortcut>
					</button>

					<button disabled inset hlmDropdownMenuItem>
						Reload
						<hlm-dropdown-menu-shortcut>⌘R</hlm-dropdown-menu-shortcut>
					</button>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});
