import { HlmSeparator, HlmSeparatorImports } from '@spartan-ng/helm/separator';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Visually or semantically separates content. */
const meta = preview.meta({
	title: 'Components/Separator',
	component: HlmSeparator,
	decorators: [
		moduleMetadata({ imports: [HlmSeparatorImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex max-w-sm flex-col gap-4 text-sm">
				<div class="flex flex-col gap-1.5">
					<div class="leading-none font-medium">spartan/ui</div>
					<div class="text-muted-foreground">An open-source UI component library.</div>
				</div>
				<hlm-separator />
				<div>A set of beautifully designed components that you can customize, extend, and build on.</div>
			</div>
		`,
	}),
});

export const Vertical = meta.story({
	render: () => ({
		template: `
			<div class="flex h-5 items-center gap-4 text-sm">
				<div>Blog</div>
				<hlm-separator orientation="vertical" />
				<div>Docs</div>
				<hlm-separator orientation="vertical" />
				<div>Source</div>
			</div>
		`,
	}),
});

export const Menu = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center gap-2 text-sm md:gap-4">
				<div class="flex flex-col gap-1">
					<span class="font-medium">Settings</span>
					<span class="text-muted-foreground text-xs">Manage preferences</span>
				</div>
				<hlm-separator orientation="vertical" />
				<div class="flex flex-col gap-1">
					<span class="font-medium">Account</span>
					<span class="text-muted-foreground text-xs">Profile & security</span>
				</div>
				<hlm-separator orientation="vertical" class="hidden md:block" />
				<div class="hidden flex-col gap-1 md:flex">
					<span class="font-medium">Help</span>
					<span class="text-muted-foreground text-xs">Support & docs</span>
				</div>
			</div>
		`,
	}),
});

export const List = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-2 text-sm">
				<dl class="flex items-center justify-between">
					<dt>Item 1</dt>
					<dd class="text-muted-foreground">Value 1</dd>
				</dl>
				<hlm-separator />
				<dl class="flex items-center justify-between">
					<dt>Item 2</dt>
					<dd class="text-muted-foreground">Value 2</dd>
				</dl>
				<hlm-separator />
				<dl class="flex items-center justify-between">
					<dt>Item 3</dt>
					<dd class="text-muted-foreground">Value 3</dd>
				</dl>
			</div>
		`,
	}),
});
