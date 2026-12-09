import { signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmContextMenuImports } from '@spartan-ng/helm/context-menu';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { HlmTypographyImports } from '@spartan-ng/helm/typography';
import { moduleMetadata } from '@storybook/angular-vite';
import { debounceTime, map } from 'rxjs/operators';

import preview from '../../.storybook/preview';

/**
 * A window overlaid on either the primary window or another dialog window, rendering the content
 * underneath inert.
 */
const meta = preview.meta({
	title: 'Components/Dialog',
	component: HlmDialog,
	decorators: [
		moduleMetadata({
			imports: [
				HlmDialogImports,
				HlmFieldImports,
				HlmInputImports,
				HlmButtonImports,
				HlmLabelImports,
				HlmSwitchImports,
				HlmTooltipImports,
				FormsModule,
				HlmTypographyImports,
				HlmDropdownMenuImports,
				HlmContextMenuImports,
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-dialog>
				<button hlmDialogTrigger hlmBtn variant="outline">Open Dialog</button>
				<hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
					<hlm-dialog-header>
						<h3 hlmDialogTitle>Edit profile</h3>
						<p hlmDialogDescription>Make changes to your profile here. Click save when you're done.</p>
					</hlm-dialog-header>
					<hlm-field-group>
						<hlm-field>
							<label hlmFieldLabel for="name">Name</label>
							<input hlmInput id="name" value="Pedro Duarte" />
						</hlm-field>
						<hlm-field>
							<label hlmFieldLabel for="username">Username</label>
							<input hlmInput id="username" value="@peduarte" />
						</hlm-field>
					</hlm-field-group>
					<hlm-dialog-footer>
						<button hlmBtn variant="outline" hlmDialogClose>Cancel</button>
						<button hlmBtn type="submit">Save changes</button>
					</hlm-dialog-footer>
				</hlm-dialog-content>
			</hlm-dialog>
		`,
	}),
});

export const NoCloseButton = meta.story({
	render: () => ({
		template: `
			<hlm-dialog>
				<button hlmDialogTrigger hlmBtn variant="outline">No Close Button</button>
				<hlm-dialog-content [showCloseButton]="false" *hlmDialogPortal="let ctx" class="sm:max-w-sm">
					<hlm-dialog-header>
						<h3 hlmDialogTitle>No Close Button</h3>
						<p hlmDialogDescription>This dialog does not have a close button in the header.</p>
					</hlm-dialog-header>
				</hlm-dialog-content>
			</hlm-dialog>
		`,
	}),
});

/**
 * Use `disableClose` to block every user-initiated dismissal (Escape, backdrop clicks, and outside
 * pointer events), or `closeOnOutsidePointerEvents` to only control whether clicks outside the
 * dialog close it. Hover the toggle labels in the example for a summary of each option, then open
 * the dialog and try Escape or a backdrop click.
 */
export const DismissOptions = meta.story({
	render: () => ({
		props: {
			_disableClose: signal(false),
			_closeOnOutsidePointerEvents: signal(true),
		},
		template: `
			<div class="flex flex-col gap-4">
				<label hlmLabel class="flex w-fit items-center" [hlmTooltip]="disableCloseTip">
					<hlm-switch class="mr-2" [checked]="_disableClose()" (checkedChange)="_disableClose.set($event)" />
					disableClose
				</label>
				<ng-template #disableCloseTip>
					<div class="max-w-56 py-1 text-sm">
						<p class="font-semibold">disableClose</p>
						<p>Ignores Escape and outside clicks. Only a close button can close the dialog.</p>
					</div>
				</ng-template>

				<label hlmLabel class="flex w-fit items-center" [hlmTooltip]="outsideClickTip">
					<hlm-switch
						class="mr-2"
						[checked]="_closeOnOutsidePointerEvents()"
						(checkedChange)="_closeOnOutsidePointerEvents.set($event)"
					/>
					closeOnOutsidePointerEvents
				</label>
				<ng-template #outsideClickTip>
					<div class="max-w-56 py-1 text-sm">
						<p class="font-semibold">closeOnOutsidePointerEvents</p>
						<p>When off, outside clicks no longer close the dialog. Escape still works.</p>
					</div>
				</ng-template>

				<hlm-dialog [disableClose]="_disableClose()" [closeOnOutsidePointerEvents]="_closeOnOutsidePointerEvents()">
					<button hlmDialogTrigger hlmBtn variant="outline" class="w-fit">Open Dialog</button>
					<hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
						<hlm-dialog-header>
							<h3 hlmDialogTitle>Dismiss options</h3>
							<p hlmDialogDescription>
								Press Escape or click the backdrop to see how the dialog reacts to the selected options.
							</p>
						</hlm-dialog-header>
						<hlm-dialog-footer>
							<button hlmBtn hlmDialogClose>Close</button>
						</hlm-dialog-footer>
					</hlm-dialog-content>
				</hlm-dialog>
			</div>
		`,
	}),
});

export const StickyFooter = meta.story({
	render: () => ({
		template: `
			<hlm-dialog>
				<button hlmDialogTrigger hlmBtn variant="outline">Sticky Footer</button>
				<hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
					<hlm-dialog-header>
						<h3 hlmDialogTitle>Sticky Footer</h3>
						<p hlmDialogDescription>This dialog has a sticky footer that stays visible while the content scrolls.</p>
					</hlm-dialog-header>
					<div class="no-scrollbar -mx-4 max-h-[50vh] overflow-y-auto px-4">
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
					</div>
					<hlm-dialog-footer>
						<button hlmBtn variant="outline" hlmDialogClose>Close</button>
					</hlm-dialog-footer>
				</hlm-dialog-content>
			</hlm-dialog>
		`,
	}),
});

export const ScrollableContent = meta.story({
	render: () => ({
		template: `
			<hlm-dialog>
				<button hlmDialogTrigger hlmBtn variant="outline">Scrollable Content</button>
				<hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-sm">
					<hlm-dialog-header>
						<h3 hlmDialogTitle>Scrollable Content</h3>
						<p hlmDialogDescription>This is a dialog with scrollable content.</p>
					</hlm-dialog-header>
					<div class="no-scrollbar -mx-4 max-h-[50vh] overflow-y-auto px-4">
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex
							ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu
							fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt
							mollit anim id est laborum.
						</p>
					</div>
				</hlm-dialog-content>
			</hlm-dialog>
		`,
	}),
});

/**
 * Spartan's dialog supports declarative usage. Simply set it's state `input` to `open` or `closed`
 * and let spartan handle the rest. This allows you to leverage the power of declarative code, like
 * listening to changes in an input field, debouncing the value, and opening the dialog only if the
 * user's enters the correct passphrase.
 */
export const DeclarativeUsage = meta.story({
	render: () => {
		const _passphrase = signal<string>('');
		const _debouncedState$ = toObservable(_passphrase).pipe(
				debounceTime(500),
				map((passphrase) => (passphrase === 'sparta' ? 'open' : 'closed')),
			);
		const _state = toSignal(_debouncedState$, { initialValue: 'closed' as 'open' | 'closed' });
		return {
			props: {
				_passphrase,
				_debouncedState$,
				_state,
			},
			template: `
				<div class="mt-6 space-y-4">
					<p hlmH4>Enter passphrase to open dialog</p>
					<div class="flex flex-col gap-2">
						<label hlmLabel for="passphrase" class="px-1">Passphrase</label>
						<input
							id="passphrase"
							name="passphrase"
							hlmInput
							[ngModelOptions]="{ standalone: true }"
							[ngModel]="_passphrase()"
							(ngModelChange)="_passphrase.set($event)"
						/>
						<p hlmMuted class="px-1">Hint: It's sparta</p>
					</div>
				</div>
				<hlm-dialog [state]="_state()" (closed)="_passphrase.set('')">
					<hlm-dialog-content *hlmDialogPortal="let ctx">
						<hlm-dialog-header class="w-[250px]">
							<h3 hlmDialogTitle>Welcome to Sparta</h3>
							<p hlmDialogDescription>Enjoy declarative dialogs.</p>
						</hlm-dialog-header>
					</hlm-dialog-content>
				</hlm-dialog>
			`,
		};
	},
});

/**
 * Use the `hlmDialogTriggerFor` on the menu button, which takes in a reference to the hlm-dialog,
 * to open the dialog from within a menu.
 */
export const InsideMenu = meta.story({
	render: () => ({
		template: `
			<div
				[hlmContextMenuTrigger]="menu"
				class="border-border flex h-[150px] w-[300px] items-center justify-center rounded-md border border-dashed text-sm"
			>
				Right click here
			</div>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-64">
					<hlm-dropdown-menu-group>
						<button inset hlmDropdownMenuItem>
							Save
							<hlm-dropdown-menu-shortcut>⌘S</hlm-dropdown-menu-shortcut>
						</button>

						<button disabled inset hlmDropdownMenuItem>
							Archive
							<hlm-dropdown-menu-shortcut>⌘A</hlm-dropdown-menu-shortcut>
						</button>

						<button hlmDropdownMenuItem inset="true" [hlmDialogTriggerFor]="dialog">
							Print
							<hlm-dropdown-menu-shortcut>⌘P</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>

			<hlm-dialog #dialog>
				<hlm-dialog-content class="sm:max-w-[425px]" *hlmDialogPortal="let ctx">
					<hlm-dialog-header>
						<h3 hlmDialogTitle>Print this page</h3>
						<p hlmDialogDescription>
							Are you sure you want to print this page? Only print if absolutely necessary! The less we print, the less
							paper we need, the better it is for our environment!
						</p>
					</hlm-dialog-header>
					<hlm-dialog-footer>
						<button hlmBtn variant="ghost" (click)="ctx.close()">Cancel</button>
						<button hlmBtn>Print</button>
					</hlm-dialog-footer>
				</hlm-dialog-content>
			</hlm-dialog>
		`,
	}),
});
