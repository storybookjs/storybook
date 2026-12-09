import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSearch } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmKbdGroup, HlmKbdImports } from '@spartan-ng/helm/kbd';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Used to display textual user input from keyboard. */
const meta = preview.meta({
	title: 'Components/Kbd',
	component: HlmKbdGroup,
	decorators: [
		moduleMetadata({
			imports: [HlmKbdImports, HlmButtonImports, HlmInputGroupImports, NgIcon],
			providers: [provideIcons({ lucideSearch })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col items-center gap-4">
				<kbd hlmKbdGroup>
					<kbd hlmKbd>⌘</kbd>
					<kbd hlmKbd>⇧</kbd>
					<kbd hlmKbd>⌥</kbd>
					<kbd hlmKbd>⌃</kbd>
				</kbd>
				<kbd hlmKbdGroup>
					<kbd hlmKbd>Ctrl</kbd>
					<span>+</span>
					<kbd hlmKbd>B</kbd>
				</kbd>
			</div>
		`,
	}),
});

/** Use the `HlmKbdGroup` component to group keyboard keys together. */
export const Group = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col items-center gap-4">
				<p class="text-muted-foreground text-sm">
					Use
					<kbd hlmKbdGroup>
						<kbd hlmKbd>Ctrl + B</kbd>
						<kbd hlmKbd>Ctrl + K</kbd>
					</kbd>
					to open the command palette
				</p>
			</div>
		`,
	}),
});

/** Use the `HlmKbd` component inside a `HlmBtn` to display a keyboard key inside a button. */
export const Button = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-wrap items-center gap-4">
				<button hlmBtn variant="outline" size="sm" class="pr-2">
					Accept
					<kbd hlmKbd>⏎</kbd>
				</button>
				<button hlmBtn variant="outline" size="sm" class="pr-2">
					Cancel
					<kbd hlmKbd>Esc</kbd>
				</button>
			</div>
		`,
	}),
});

/**
 * Use the `HlmKbd` component inside a `HlmInputGroupAddon` to display a keyboard key inside an
 * input group.
 */
export const InputGroup = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-xs flex-col gap-6">
				<div hlmInputGroup>
					<input hlmInputGroupInput placeholder="Search..." />
					<div hlmInputGroupAddon>
						<ng-icon name="lucideSearch" />
					</div>
					<div hlmInputGroupAddon align="inline-end">
						<kbd hlmKbd>⌘</kbd>
						<kbd hlmKbd>K</kbd>
					</div>
				</div>
			</div>
		`,
	}),
});
