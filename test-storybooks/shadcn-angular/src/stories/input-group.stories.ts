import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormField, FormRoot, email, form, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideCheck,
	lucideChevronDown,
	lucideCreditCard,
	lucideEllipsis,
	lucideInfo,
	lucideLink2,
	lucideLoader,
	lucideMail,
	lucideSearch,
	lucideStar,
} from '@ng-icons/lucide';
import {
	tablerBrandJavascript,
	tablerCheck,
	tablerCopy,
	tablerCornerDownLeft,
	tablerInfoCircle,
	tablerRefresh,
	tablerStar,
} from '@ng-icons/tabler-icons';
import { HlmButtonGroupImports } from '@spartan-ng/helm/button-group';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputGroup, HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmKbdImports } from '@spartan-ng/helm/kbd';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A flexible input group that combines inputs with addons, prefixes, and suffixes to improve
 * usability.
 */
const meta = preview.meta({
	title: 'Components/Input Group',
	component: HlmInputGroup,
	decorators: [
		moduleMetadata({
			imports: [
				HlmInputGroupImports,
				NgIcon,
				HlmPopoverImports,
				HlmKbdImports,
				HlmDropdownMenuImports,
				HlmSpinnerImports,
				HlmTooltipImports,
				HlmLabelImports,
				HlmButtonGroupImports,
				CdkTextareaAutosize,
			],
			providers: [
				provideIcons({ lucideCheck,
				lucideChevronDown,
				lucideCreditCard,
				lucideEllipsis,
				lucideInfo,
				lucideLink2,
				lucideLoader,
				lucideMail,
				lucideSearch,
				lucideStar,
				tablerBrandJavascript,
				tablerCheck,
				tablerCopy,
				tablerCornerDownLeft,
				tablerInfoCircle,
				tablerRefresh,
				tablerStar }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="max-w-sm">
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Search..." />
					<hlm-input-group-addon>
						<ng-icon name="lucideSearch" />
					</hlm-input-group-addon>
					<hlm-input-group-addon align="inline-end">12 results</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

export const Icon = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Search..." />
					<hlm-input-group-addon>
						<ng-icon name="lucideSearch" />
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<input hlmInputGroupInput type="email" placeholder="Enter your email" />
					<hlm-input-group-addon>
						<ng-icon name="lucideMail" />
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Card number" />
					<hlm-input-group-addon>
						<ng-icon name="lucideCreditCard" />
					</hlm-input-group-addon>
					<hlm-input-group-addon align="inline-end">
						<ng-icon name="lucideCheck" />
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Card number" />
					<hlm-input-group-addon align="inline-end">
						<ng-icon name="lucideStar" />
						<ng-icon name="lucideInfo" />
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

export const Text = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<hlm-input-group-addon>
						<hlm-input-group-text>$</hlm-input-group-text>
					</hlm-input-group-addon>
					<input hlmInputGroupInput placeholder="0.00" />
					<hlm-input-group-addon align="inline-end">
						<hlm-input-group-text>USD</hlm-input-group-text>
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<hlm-input-group-addon>
						<hlm-input-group-text>https://</hlm-input-group-text>
					</hlm-input-group-addon>
					<input hlmInputGroupInput placeholder="example.com" class="pl-0.5!" />
					<hlm-input-group-addon align="inline-end">
						<hlm-input-group-text>.com</hlm-input-group-text>
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Enter your username" />
					<hlm-input-group-addon align="inline-end">
						<hlm-input-group-text>&#64;company.com</hlm-input-group-text>
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<textarea hlmInputGroupTextarea placeholder="Enter your message"></textarea>
					<hlm-input-group-addon align="block-end">
						<hlm-input-group-text class="text-muted-foreground text-xs">120 characters left</hlm-input-group-text>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

export const Button = meta.story({
	render: () => {
		const _isCopied = signal(false);
		const _isFavorite = signal(false);
		const _favoriteClass = computed(() =>
			_isFavorite() ? '[&>svg]:fill-blue-600 [&>svg]:stroke-blue-600' : '',
		);
		return {
			props: {
				_isCopied,
				_isFavorite,
				_favoriteClass,
				_copy(text: string) {
					void navigator.clipboard.writeText(text);
					this._isCopied.set(true);

					setTimeout(() => {
						this._isCopied.set(false);
					}, 3000);
				},
				_toggleFavorite(): void {
					this._isFavorite.update((f) => !f);
				},
			},
			template: `
				<div class="grid w-full max-w-sm gap-6">
					<hlm-input-group>
						<input hlmInputGroupInput placeholder="https://github.com/spartan-ng/spartan" readOnly />
						<hlm-input-group-addon align="inline-end">
							<button
								hlmInputGroupButton
								aria-label="Copy"
								title="Copy"
								size="icon-xs"
								(click)="_copy('https://github.com/spartan-ng/spartan')"
							>
								<ng-icon [name]="_isCopied() ? 'tablerCheck' : 'tablerCopy'" />
							</button>
						</hlm-input-group-addon>
					</hlm-input-group>
					<hlm-input-group class="[--radius:9999px]">
						<hlm-input-group-addon>
							<button
								hlmInputGroupButton
								variant="secondary"
								size="icon-xs"
								hlmPopoverTrigger
								[hlmPopoverTriggerFor]="brnPopover"
							>
								<ng-icon name="tablerInfoCircle" />
							</button>
						</hlm-input-group-addon>

						<hlm-input-group-addon class="text-muted-foreground pl-1.5">https://</hlm-input-group-addon>
						<input hlmInputGroupInput id="input-secure-19" />
						<hlm-input-group-addon align="inline-end">
							<button hlmInputGroupButton size="icon-xs" (click)="_toggleFavorite()">
								<ng-icon name="tablerStar" [class]="_favoriteClass()" />
							</button>
						</hlm-input-group-addon>
					</hlm-input-group>
					<hlm-input-group>
						<input hlmInputGroupInput placeholder="Type to search..." />
						<hlm-input-group-addon align="inline-end">
							<button hlmInputGroupButton variant="secondary">Search</button>
						</hlm-input-group-addon>
					</hlm-input-group>

					<hlm-popover sideOffset="10" align="start" #brnPopover="brnPopover">
						<hlm-popover-content class="flex flex-col gap-1 rounded-xl text-sm" *hlmPopoverPortal="let ctx">
							<p class="font-medium">Your connection is not secure.</p>
							<p>You should not enter any sensitive information on this site.</p>
						</hlm-popover-content>
					</hlm-popover>
				</div>
			`,
		};
	},
});

export const Kbd = meta.story({
	render: () => ({
		template: `
			<div class="max-w-sm">
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Search..." />
					<hlm-input-group-addon>
						<ng-icon name="lucideSearch" />
					</hlm-input-group-addon>
					<hlm-input-group-addon align="inline-end">
						<kbd hlmKbd>⌘K</kbd>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

export const Dropdown = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Enter file name" />

					<hlm-input-group-addon align="inline-end">
						<button
							hlmInputGroupButton
							variant="ghost"
							aria-label="More"
							size="icon-xs"
							[hlmDropdownMenuTrigger]="fileMenu"
							align="end"
						>
							<ng-icon name="lucideEllipsis" />
						</button>
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group class="[--radius:1rem]">
					<input hlmInputGroupInput placeholder="Enter search query" />

					<hlm-input-group-addon align="inline-end">
						<button
							hlmInputGroupButton
							variant="ghost"
							class="pe-1.5! text-xs"
							[hlmDropdownMenuTrigger]="searchMenu"
							align="end"
						>
							Search In...
							<ng-icon name="lucideChevronDown" />
						</button>
					</hlm-input-group-addon>
				</hlm-input-group>

				<ng-template #fileMenu>
					<hlm-dropdown-menu class="w-48">
						<button hlmDropdownMenuItem>Settings</button>
						<button hlmDropdownMenuItem>Copy path</button>
						<button hlmDropdownMenuItem>Open location</button>
					</hlm-dropdown-menu>
				</ng-template>

				<ng-template #searchMenu>
					<hlm-dropdown-menu class="w-56 [--radius:0.95rem]">
						<button hlmDropdownMenuItem>Documentation</button>
						<button hlmDropdownMenuItem>Blog Posts</button>
						<button hlmDropdownMenuItem>Changelog</button>
					</hlm-dropdown-menu>
				</ng-template>
			</div>
		`,
	}),
});

export const Spinner = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Searching..." />
					<hlm-input-group-addon align="inline-end">
						<hlm-spinner />
					</hlm-input-group-addon>
				</hlm-input-group>

				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Processing..." />
					<hlm-input-group-addon>
						<hlm-spinner />
					</hlm-input-group-addon>
				</hlm-input-group>

				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Saving changes..." />
					<hlm-input-group-addon align="inline-end">
						<hlm-input-group-text>Saving...</hlm-input-group-text>
						<hlm-spinner />
					</hlm-input-group-addon>
				</hlm-input-group>

				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Refreshing data..." />
					<hlm-input-group-addon>
						<ng-icon name="lucideLoader" class="motion-safe:animate-spin" />
					</hlm-input-group-addon>

					<hlm-input-group-addon align="inline-end">
						<hlm-input-group-text>Please wait...</hlm-input-group-text>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

/**
 * Input groups also work with textarea components. Use `block-start` or `block-end` for alignment.
 */
export const Textarea = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<textarea
						hlmInputGroupTextarea
						id="textarea-code-32"
						placeholder="console.log('Hello, world!');"
						class="min-h-50"
					></textarea>
					<hlm-input-group-addon align="block-end" class="border-t">
						<hlm-input-group-text>Line 1, Column 1</hlm-input-group-text>
						<button hlmInputGroupButton size="sm" class="ml-auto" variant="default">
							Run
							<ng-icon name="tablerCornerDownLeft" />
						</button>
					</hlm-input-group-addon>
					<hlm-input-group-addon align="block-start" class="border-b">
						<hlm-input-group-text class="font-mono font-medium">
							<ng-icon name="tablerBrandJavascript" />
							script.js
						</hlm-input-group-text>
						<button hlmInputGroupButton class="ml-auto" size="icon-xs">
							<ng-icon name="tablerRefresh" />
						</button>
						<button hlmInputGroupButton variant="ghost" size="icon-xs">
							<ng-icon name="tablerCopy" />
						</button>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

/** Add tooltips to provide additional context or help. */
export const Tooltip = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Enter password" type="password" />
					<hlm-input-group-addon align="inline-end">
						<button
							hlmInputGroupButton
							[hlmTooltip]="'Password must be at least 8 characters'"
							variant="ghost"
							aria-label="Info"
							size="icon-xs"
						>
							<ng-icon name="lucideInfo" />
						</button>
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Your email address" />
					<hlm-input-group-addon align="inline-end">
						<button hlmInputGroupButton [hlmTooltip]="tooltip" variant="ghost" aria-label="Info" size="icon-xs">
							<ng-icon name="lucideInfo" />
						</button>
						<ng-template #tooltip>We'll use this to send you notifications</ng-template>
					</hlm-input-group-addon>
				</hlm-input-group>
				<hlm-input-group>
					<input hlmInputGroupInput placeholder="Enter API key" />
					<hlm-input-group-addon>
						<button
							hlmInputGroupButton
							[hlmTooltip]="'Click for help with API keys'"
							position="left"
							variant="ghost"
							aria-label="Info"
							size="icon-xs"
						>
							<ng-icon name="lucideInfo" />
						</button>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

/** Add labels within input groups to improve accessibility. */
export const Label = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<input hlmInputGroupInput id="email" placeholder="spartan" />
					<hlm-input-group-addon>
						<label for="email" hlmLabel>&#64;</label>
					</hlm-input-group-addon>
				</hlm-input-group>

				<hlm-input-group>
					<input hlmInputGroupInput id="email-2" placeholder="spartan-ng@github.com" />
					<hlm-input-group-addon align="block-start">
						<label for="email-2" class="text-foreground" hlmLabel>Email</label>
						<button
							hlmInputGroupButton
							[hlmTooltip]="tooltip"
							variant="ghost"
							aria-label="Help"
							class="ml-auto rounded-full"
							size="icon-xs"
						>
							<ng-icon name="lucideInfo" />
						</button>
						<ng-template #tooltip>We'll use this to send you notifications</ng-template>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

/** Wrap input groups with button groups to create prefixes and suffixes. */
export const ButtonGroup = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-button-group>
					<hlm-button-group-text>
						<label hlmLabel for="url">https://</label>
					</hlm-button-group-text>
					<hlm-input-group>
						<input hlmInputGroupInput id="url" />
						<hlm-input-group-addon align="inline-end">
							<ng-icon name="lucideLink2" />
						</hlm-input-group-addon>
					</hlm-input-group>
					<hlm-button-group-text>.com</hlm-button-group-text>
				</hlm-button-group>
			</div>
		`,
	}),
});

/**
 * Add the `data-slot="input-group-control"` attribute to your custom input for automatic behavior
 * and focus state handling.
 *
 * No style is applied to the custom input. Apply your own styles using the `class` prop.
 */
export const CustomInput = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-sm gap-6">
				<hlm-input-group>
					<textarea
						data-slot="input-group-control"
						placeholder="Autoresize textarea..."
						cdkTextareaAutosize
						class="flex min-h-16 w-full resize-none rounded-md bg-transparent px-3 py-2.5 text-base transition-[color,box-shadow] outline-none md:text-sm"
					></textarea>

					<hlm-input-group-addon align="block-end">
						<button hlmInputGroupButton class="ml-auto" size="sm" variant="default">Submit</button>
					</hlm-input-group-addon>
				</hlm-input-group>
			</div>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-input-group-form-preview',
	imports: [FormRoot, FormField, HlmInputGroupImports, HlmLabelImports, HlmTooltipImports, NgIcon],
	providers: [provideIcons({ lucideInfo })],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'grid w-full max-w-sm gap-6' },
	template: `
		<form [formRoot]="form">
			<hlm-input-group>
				<input hlmInputGroupInput id="email-form" placeholder="spartan-ng@github.com" [formField]="form.email" />
				<hlm-input-group-addon align="block-start">
					<label for="email-form" class="text-foreground" hlmLabel>Email</label>
					<button
						hlmInputGroupButton
						[hlmTooltip]="tooltip"
						variant="ghost"
						aria-label="Help"
						class="ml-auto rounded-full"
						size="icon-xs"
					>
						<ng-icon name="lucideInfo" />
					</button>
					<ng-template #tooltip>We'll use this to send you notifications</ng-template>
				</hlm-input-group-addon>
				<hlm-input-group-addon align="block-end">
					<button
						hlmInputGroupButton
						class="ml-auto"
						size="sm"
						variant="default"
						type="submit"
						[disabled]="form().submitting()"
					>
						Submit
					</button>
				</hlm-input-group-addon>
			</hlm-input-group>
		</form>
	`,
})
class InputGroupFormPreview {
	protected readonly _model = signal({
		email: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.email, { message: 'Email is required' });
			email(schemaPath.email, { message: 'Enter a valid email address' });
		},
		{
			submission: {
				action: async () => {
					const model = this._model();
					console.log(model);
				},
			},
		},
	);
}

export const Form = meta.story({
	decorators: [moduleMetadata({ imports: [InputGroupFormPreview] })],
	render: () => ({
		template: `
			<spartan-input-group-form-preview />
		`,
	}),
});
