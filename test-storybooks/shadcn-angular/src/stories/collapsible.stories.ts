import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideChevronRight,
	lucideChevronsUpDown,
	lucideFile,
	lucideFolder,
	lucideMaximize,
	lucideMinimize,
	lucidePlus,
	lucideTrash2,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCollapsible, HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmTabsImports } from '@spartan-ng/helm/tabs';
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
			providers: [
				provideIcons({ lucideChevronsUpDown,
				lucideMaximize,
				lucideMinimize,
				lucidePlus,
				lucideTrash2 }),
			],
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

/**
 * Animate the height with the `--brn-collapsible-content-height` variable. Rows added while the
 * panel is open are measured as they change, so it animates to fit its new height.
 */
export const DynamicContent = meta.story({
	name: 'Dynamic content',
	render: () => {
		const NAMES = ['Olivia Martin', 'Jackson Lee', 'Isabella Nguyen', 'William Kim', 'Sofia Davis', 'Liam Johnson'];
		const members = signal(NAMES.slice(0, 3));
		const isFull = computed(() => members().length >= NAMES.length);
		return {
			props: {
				members,
				isFull,
				addMember(): void {
					const next = NAMES[this.members().length];
					if (next === undefined) return;
					this.members.update((members) => [...members, next]);
				},
				clear(): void {
					this.members.set([]);
				},
			},
			template: `
				<hlm-collapsible class="flex w-[320px] flex-col gap-2">
					<div class="flex items-center justify-between gap-4">
						<h4 class="text-sm font-semibold">Team · {{ members().length }} members</h4>
						<button hlmCollapsibleTrigger hlmBtn variant="ghost" size="icon" class="size-8">
							<ng-icon name="lucideChevronsUpDown" />
							<span class="sr-only">Toggle</span>
						</button>
					</div>

					<!-- The host's scrollHeight covers all content - the leading line and every row - so the
					height animates to fit even with this text sitting outside the rows wrapper. -->
					<hlm-collapsible-content
						class="block overflow-hidden transition-all data-[state=closed]:block data-[state=closed]:h-0 data-[state=open]:h-(--brn-collapsible-content-height)"
					>
						Everyone listed here can view and edit this project.
						<div class="mt-2 flex flex-col gap-2">
							@for (member of members(); track $index) {
								<div class="rounded-md border px-4 py-2 text-sm">{{ member }}</div>
							}
							<button hlmBtn variant="outline" size="sm" (click)="isFull() ? clear() : addMember()">
								@if (isFull()) {
									<ng-icon name="lucideTrash2" />
									Clear
								} @else {
									<ng-icon name="lucidePlus" />
									Add member
								}
							</button>
						</div>
					</hlm-collapsible-content>
				</hlm-collapsible>
			`,
		};
	},
});

// It draws components of its own file: the story draws the example as the component it is in spartan's docs.
type FileTreeItem = { name: string; items?: FileTreeItem[] };

const FILE_TREE: FileTreeItem[] = [
	{
		name: 'components',
		items: [
			{
				name: 'ui',
				items: [
					{ name: 'button.ts' },
					{ name: 'card.ts' },
					{ name: 'dialog.ts' },
					{ name: 'input.ts' },
					{ name: 'select.ts' },
					{ name: 'table.ts' },
				],
			},
			{ name: 'login-form.ts' },
			{ name: 'register-form.ts' },
		],
	},
	{
		name: 'lib',
		items: [{ name: 'utils.ts' }, { name: 'cn.ts' }, { name: 'api.ts' }],
	},
	{
		name: 'services',
		items: [{ name: 'media-query.ts' }, { name: 'auth.ts' }, { name: 'local-storage.ts' }],
	},
	{
		name: 'types',
		items: [{ name: 'index.d.ts' }, { name: 'api.d.ts' }],
	},
	{
		name: 'public',
		items: [{ name: 'favicon.ico' }, { name: 'logo.svg' }, { name: 'images' }],
	},
	{ name: 'app.ts' },
	{ name: 'layout.ts' },
	{ name: 'globals.css' },
	{ name: 'package.json' },
	{ name: 'tsconfig.json' },
	{ name: 'README.md' },
	{ name: '.gitignore' },
];

@Component({
	selector: 'spartan-file-tree-node',
	imports: [HlmCollapsibleImports, HlmButtonImports, NgIcon, FileTreeNode],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		@if (item().items; as children) {
			<hlm-collapsible class="w-full">
				<button
					hlmCollapsibleTrigger
					hlmBtn
					variant="ghost"
					size="sm"
					class="group hover:bg-accent hover:text-accent-foreground w-full justify-start transition-none"
				>
					<ng-icon name="lucideChevronRight" class="transition-transform group-data-[state=open]:rotate-90" />
					<ng-icon name="lucideFolder" />
					{{ item().name }}
				</button>
				<hlm-collapsible-content class="mt-1 ml-5 flex flex-col gap-1">
					@for (child of children; track child.name) {
						<spartan-file-tree-node [item]="child" />
					}
				</hlm-collapsible-content>
			</hlm-collapsible>
		} @else {
			<button hlmBtn variant="link" size="sm" class="text-foreground w-full justify-start gap-2">
				<ng-icon name="lucideFile" />
				<span>{{ item().name }}</span>
			</button>
		}
	`,
})
class FileTreeNode {
	public readonly item = input.required<FileTreeItem>();
}

@Component({
	selector: 'spartan-collapsible-file-tree',
	imports: [HlmCollapsibleImports, HlmButtonImports, HlmCardImports, HlmTabsImports, FileTreeNode],
	providers: [provideIcons({ lucideChevronRight, lucideFile, lucideFolder })],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'mx-auto w-full max-w-xs' },
	template: `
		<hlm-card size="sm">
			<hlm-card-header>
				<hlm-tabs tab="explorer">
					<hlm-tabs-list class="w-full">
						<button hlmTabsTrigger="explorer">Explorer</button>
						<button hlmTabsTrigger="outline">Outline</button>
					</hlm-tabs-list>
				</hlm-tabs>
			</hlm-card-header>
			<div hlmCardContent>
				<div class="flex flex-col gap-1">
					@for (item of fileTree; track item.name) {
						<spartan-file-tree-node [item]="item" />
					}
				</div>
			</div>
		</hlm-card>
	`,
})
class CollapsibleFileTree {
	public readonly fileTree = FILE_TREE;
}

/** Use nested collapsibles to build a file tree. */
export const FileTree = meta.story({
	name: 'File tree',
	decorators: [moduleMetadata({ imports: [CollapsibleFileTree] })],
	render: () => ({
		template: `
			<spartan-collapsible-file-tree />
		`,
	}),
});
