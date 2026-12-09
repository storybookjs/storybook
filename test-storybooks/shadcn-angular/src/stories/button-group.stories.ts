import { signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideArchive,
	lucideArrowLeft,
	lucideArrowRight,
	lucideAudioLines,
	lucideBot,
	lucideCalendarPlus,
	lucideCheck,
	lucideChevronDown,
	lucideChevronRight,
	lucideClock,
	lucideCopy,
	lucideEllipsis,
	lucideListFilterPlus,
	lucideMailCheck,
	lucideMinus,
	lucidePlus,
	lucideSearch,
	lucideShare,
	lucideTag,
	lucideTrash,
	lucideTriangleAlert,
	lucideUserRoundX,
	lucideVolumeOff,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmButtonGroup, HlmButtonGroupImports } from '@spartan-ng/helm/button-group';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A container that groups related buttons together with consistent styling. */
const meta = preview.meta({
	title: 'Components/Button Group',
	component: HlmButtonGroup,
	decorators: [
		moduleMetadata({
			imports: [
				HlmButtonImports,
				HlmButtonGroupImports,
				HlmDropdownMenuImports,
				NgIcon,
				HlmInputImports,
				HlmInputGroupImports,
				HlmTooltipImports,
				HlmSelectImports,
				HlmPopoverImports,
			],
			providers: [
				provideIcons({ lucideArchive,
				lucideArrowLeft,
				lucideArrowRight,
				lucideAudioLines,
				lucideBot,
				lucideCalendarPlus,
				lucideCheck,
				lucideChevronDown,
				lucideChevronRight,
				lucideClock,
				lucideCopy,
				lucideEllipsis,
				lucideListFilterPlus,
				lucideMailCheck,
				lucideMinus,
				lucidePlus,
				lucideSearch,
				lucideShare,
				lucideTag,
				lucideTrash,
				lucideTriangleAlert,
				lucideUserRoundX,
				lucideVolumeOff }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			label: signal('personal'),
		},
		template: `
			<div hlmButtonGroup>
				<div hlmButtonGroup class="hidden sm:flex">
					<button hlmBtn variant="outline" size="icon" aria-label="Go Back">
						<ng-icon name="lucideArrowLeft" />
					</button>
				</div>
				<div hlmButtonGroup>
					<button hlmBtn variant="outline">Archive</button>
					<button hlmBtn variant="outline">Report</button>
				</div>
				<div hlmButtonGroup>
					<button hlmBtn variant="outline">Snooze</button>
					<button hlmBtn variant="outline" aria-label="More Options" [hlmDropdownMenuTrigger]="menu" align="end">
						<ng-icon name="lucideEllipsis" />
					</button>
				</div>
			</div>
			<ng-template #menu>
				<hlm-dropdown-menu class="w-52">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideMailCheck" />
							<span>Mark as Read</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideArchive" />
							<span>Archive</span>
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideClock" />
							<span>Snooze</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideCalendarPlus" />
							<span>Add to Calendar</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideListFilterPlus" />
							<span>Add to List</span>
						</button>
						<button
							hlmDropdownMenuItem
							class="flex justify-between"
							align="start"
							side="right"
							[hlmDropdownMenuTrigger]="submenu"
						>
							<div class="flex items-center gap-2">
								<ng-icon name="lucideTag" />
								<span>Label as...</span>
							</div>
							<ng-icon name="lucideChevronRight" />
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button
							hlmDropdownMenuItem
							variant="destructive"
							class="hover:bg-destructive/10 dark:hover:bg-destructive/40"
						>
							<ng-icon name="lucideTrash" />
							<span>Delete</span>
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
			<ng-template #submenu>
				<hlm-dropdown-menu-sub class="w-40">
					<button hlmDropdownMenuRadio [checked]="label() === 'personal'" (click)="label.set('personal')">
						<hlm-dropdown-menu-radio-indicator />
						<span>Personal</span>
					</button>
					<button hlmDropdownMenuRadio [checked]="label() === 'work'" (click)="label.set('work')">
						<hlm-dropdown-menu-radio-indicator />
						<span>Work</span>
					</button>
					<button hlmDropdownMenuRadio [checked]="label() === 'other'" (click)="label.set('other')">
						<hlm-dropdown-menu-radio-indicator />
						<span>Other</span>
					</button>
				</hlm-dropdown-menu-sub>
			</ng-template>
		`,
	}),
});

/** Set the `orientation` prop to change the button group layout. */
export const Orientation = meta.story({
	render: () => ({
		template: `
			<div hlmButtonGroup orientation="vertical" aria-label="Media controls" class="h-fit">
				<button hlmBtn variant="outline" size="icon">
					<ng-icon name="lucidePlus" />
				</button>
				<button hlmBtn variant="outline" size="icon">
					<ng-icon name="lucideMinus" />
				</button>
			</div>
		`,
	}),
});

/** Control the size of buttons using the `size` prop on individual buttons. */
export const Size = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col items-start gap-8">
				<div hlmButtonGroup>
					<button hlmBtn variant="outline" size="sm">Small</button>
					<button hlmBtn variant="outline" size="sm">Button</button>
					<button hlmBtn variant="outline" size="sm">Group</button>
					<button hlmBtn variant="outline" size="icon-sm">
						<ng-icon name="lucidePlus" />
					</button>
				</div>
				<div hlmButtonGroup>
					<button hlmBtn variant="outline">Default</button>
					<button hlmBtn variant="outline">Button</button>
					<button hlmBtn variant="outline">Group</button>
					<button hlmBtn variant="outline" size="icon">
						<ng-icon name="lucidePlus" />
					</button>
				</div>
				<div hlmButtonGroup>
					<button hlmBtn variant="outline" size="lg">Large</button>
					<button hlmBtn variant="outline" size="lg">Button</button>
					<button hlmBtn variant="outline" size="lg">Group</button>
					<button hlmBtn variant="outline" size="icon-lg">
						<ng-icon name="lucidePlus" />
					</button>
				</div>
			</div>
		`,
	}),
});

/** Nest `HlmButtonGroup` to create button groups with spacing. */
export const Nested = meta.story({
	render: () => ({
		template: `
			<div hlmButtonGroup>
				<div hlmButtonGroup>
					<button hlmBtn variant="outline" size="sm">1</button>
					<button hlmBtn variant="outline" size="sm">2</button>
					<button hlmBtn variant="outline" size="sm">3</button>
					<button hlmBtn variant="outline" size="sm">4</button>
					<button hlmBtn variant="outline" size="sm">5</button>
				</div>
				<div hlmButtonGroup>
					<button hlmBtn variant="outline" size="icon-sm" aria-label="Previous">
						<ng-icon name="lucideArrowLeft" />
					</button>
					<button hlmBtn variant="outline" size="icon-sm" aria-label="Next">
						<ng-icon name="lucideArrowRight" />
					</button>
				</div>
			</div>
		`,
	}),
});

/**
 * The `HlmButtonGroupSeparator` component visually divides buttons within a group.
 *
 * Buttons with variant `outline` do not need a separator since they have a border. For other
 * variants, a separator is recommended to improve the visual hierarchy.
 */
export const Separator = meta.story({
	render: () => ({
		template: `
			<div hlmButtonGroup>
				<button hlmBtn variant="secondary" size="sm">Copy</button>
				<hlm-button-group-separator />
				<button hlmBtn variant="secondary" size="sm">Paste</button>
			</div>
		`,
	}),
});

/**
 * Create a split button group by adding two buttons separated by a `HlmButtonGroupSeparator` .
 */
export const Split = meta.story({
	render: () => ({
		template: `
			<div hlmButtonGroup>
				<button hlmBtn variant="secondary">Button</button>
				<hlm-button-group-separator />
				<button hlmBtn variant="secondary" size="icon">
					<ng-icon name="lucidePlus" />
				</button>
			</div>
		`,
	}),
});

/** Add text to the button group using the `HlmButtonGroupText` component. */
export const WithText = meta.story({
	name: 'With text',
	render: () => ({
		template: `
			<div hlmButtonGroup>
				<span hlmButtonGroupText>https://</span>
				<input hlmInput placeholder="Website url" class="z-10" />
				<button hlmBtn variant="outline" size="icon">
					<ng-icon name="lucideCopy" />
				</button>
			</div>
		`,
	}),
});

/** Wrap an `HlmInput` component with buttons. */
export const Input = meta.story({
	render: () => ({
		template: `
			<div hlmButtonGroup>
				<input hlmInput placeholder="Search..." />
				<button hlmBtn variant="outline">
					<ng-icon name="lucideSearch" />
				</button>
			</div>
		`,
	}),
});

/** Wrap an `HlmInputGroup` component to create complex input layouts */
export const InputGroup = meta.story({
	render: () => ({
		props: {
			voiceEnabled: signal(false),
		},
		template: `
			<div hlmButtonGroup class="[--radius:9999rem]">
				<div hlmButtonGroup>
					<button hlmBtn variant="outline" size="icon">
						<ng-icon name="lucidePlus" />
					</button>
				</div>
				<div hlmButtonGroup>
					<div hlmInputGroup>
						<input
							hlmInputGroupInput
							[placeholder]="voiceEnabled() ? 'Record and send audio...' : 'Send a message...'"
							[disabled]="voiceEnabled()"
						/>
						<div hlmInputGroupAddon align="inline-end">
							<button
								hlmInputGroupButton
								[hlmTooltip]="'Voice Mode'"
								size="icon-xs"
								[attr.data-active]="voiceEnabled()"
								[attr.aria-pressed]="voiceEnabled()"
								class="data-[active=true]:bg-orange-100 data-[active=true]:text-orange-700 dark:data-[active=true]:bg-orange-800 dark:data-[active=true]:text-orange-100"
								(click)="voiceEnabled.set(!voiceEnabled())"
							>
								<ng-icon name="lucideAudioLines" />
							</button>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

/** Create a split button group with a `HlmDropdownMenu` component . */
export const DropdownMenu = meta.story({
	render: () => ({
		template: `
			<div hlmButtonGroup>
				<button hlmBtn variant="outline">Follow</button>
				<button hlmBtn variant="outline" size="icon" [hlmDropdownMenuTrigger]="menu" align="end">
					<ng-icon name="lucideChevronDown" />
				</button>
			</div>
			<ng-template #menu>
				<hlm-dropdown-menu class="w-[49] [--radius:1rem]">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideVolumeOff" />
							<span>Muted Conversation</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideCheck" />
							<span>Mark as Read</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideTriangleAlert" />
							<span>Report Conversation</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideUserRoundX" />
							<span>Block User</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideShare" />
							<span>Share Conversation</span>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideCopy" />
							<span>Copy Conversation</span>
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button
							hlmDropdownMenuItem
							variant="destructive"
							class="hover:bg-destructive/10 dark:hover:bg-destructive/40"
						>
							<ng-icon name="lucideTrash" class="!text-destructive" />
							<span>Delete Conversation</span>
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

/** Pair with a `Select` component. */
export const Select = meta.story({
	render: () => ({
		template: `
			<div hlmButtonGroup>
				<div hlmButtonGroup class="[&>hlm-select>hlm-select-trigger>button]:rounded-r-none">
					<hlm-select class="inline-block" value="$">
						<hlm-select-trigger>
							<hlm-select-value placeholder="Select an option" />
						</hlm-select-trigger>
						<hlm-select-content *hlmSelectPortal class="!min-w-40">
							<hlm-select-group>
								<hlm-select-item value="$">
									<span>
										$
									</span>
									<span class="text-muted-foreground">US Dollar</span>
								</hlm-select-item>
								<hlm-select-item value="€">
									<span>
										€
									</span>
									<span class="text-muted-foreground">Euro</span>
								</hlm-select-item>
								<hlm-select-item value="£">
									<span>
										£
									</span>
									<span class="text-muted-foreground">British Pound</span>
								</hlm-select-item>
							</hlm-select-group>
						</hlm-select-content>
					</hlm-select>
					<input hlmInput placeholder="10.00" />
				</div>
				<div hlmButtonGroup>
					<button hlmBtn variant="outline" size="icon">
						<ng-icon name="lucideArrowRight" />
					</button>
				</div>
			</div>
		`,
	}),
});

/** Use with a `Popover` component. */
export const Popover = meta.story({
	render: () => ({
		template: `
			<hlm-popover sideOffset="5" align="end">
				<div hlmButtonGroup>
					<button hlmBtn variant="outline">
						<ng-icon name="lucideBot" />
						Copilot
					</button>
					<button id="edit-profile" variant="outline" hlmPopoverTrigger hlmBtn variant="outline" size="icon">
						<ng-icon name="lucideChevronDown" />
					</button>
					<hlm-popover-content class="rounded-xl p-0 text-sm" *hlmPopoverPortal="let ctx">
						<div class="border-input border-b px-4 py-3">
							<div class="text-sm font-medium">Agent Tasks</div>
						</div>
						<div class="p-4 text-sm">
							<textarea
								hlmInput
								placeholder="Describe your task in natural language."
								class="mb-4 min-h-16 resize-none"
							></textarea>
							<p class="mb-2 font-medium">Start a new task with Copilot</p>
							<p class="text-muted-foreground">
								Describe your task in natural language. Copilot will work in the background and open a pull request for
								your review.
							</p>
						</div>
					</hlm-popover-content>
				</div>
			</hlm-popover>
		`,
	}),
});
