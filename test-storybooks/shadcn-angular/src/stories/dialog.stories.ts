import { Component, inject, signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { BrnDialog, BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButton, HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmContextMenuImports } from '@spartan-ng/helm/context-menu';
import {
	HlmDialog,
	HlmDialogDescription,
	HlmDialogHeader,
	HlmDialogImports,
	HlmDialogService,
	HlmDialogTitle,
} from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { HlmTableImports } from '@spartan-ng/helm/table';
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

// It uses `toObservable()` and `toSignal()`, which only a component can: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-dialog-declarative-preview',
	imports: [FormsModule, HlmDialogImports, HlmLabelImports, HlmInputImports, HlmTypographyImports],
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
})
class DialogDeclarativePreview {
	protected readonly _passphrase = signal<string>('');
	private readonly _debouncedState$ = toObservable(this._passphrase).pipe(
		debounceTime(500),
		map((passphrase) => (passphrase === 'sparta' ? 'open' : 'closed')),
	);
	protected readonly _state = toSignal(this._debouncedState$, { initialValue: 'closed' as 'open' | 'closed' });
}

/**
 * Spartan's dialog supports declarative usage. Simply set it's state `input` to `open` or `closed`
 * and let spartan handle the rest. This allows you to leverage the power of declarative code, like
 * listening to changes in an input field, debouncing the value, and opening the dialog only if the
 * user's enters the correct passphrase.
 */
export const DeclarativeUsage = meta.story({
	decorators: [moduleMetadata({ imports: [DialogDeclarativePreview] })],
	render: () => ({
		template: `
			<spartan-dialog-declarative-preview />
		`,
	}),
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

// It uses `inject()`, which only a component can: the story draws the example as the component it is in spartan's docs.
type ExampleUser = {
	name: string;
	email: string;
	phone: string;
};

@Component({
	selector: 'spartan-dialog-dynamic-component-preview',
	imports: [HlmButton],
	template: `
		<button hlmBtn (click)="openDynamicComponent()">Select User</button>
	`,
})
class DialogDynamicPreview {
	private readonly _hlmDialogService = inject(HlmDialogService);

	private readonly _users: ExampleUser[] = [
		{
			name: 'Helena Chambers',
			email: 'helenachambers@chorizon.com',
			phone: '+1 (812) 588-3759',
		},
		{
			name: 'Josie Crane',
			email: 'josiecrane@hinway.com',
			phone: '+1 (884) 523-3324',
		},
		{
			name: 'Lou Hartman',
			email: 'louhartman@optyk.com',
			phone: '+1 (912) 479-3998',
		},
		{
			name: 'Lydia Zimmerman',
			email: 'lydiazimmerman@ultrasure.com',
			phone: '+1 (944) 511-2111',
		},
	];

	public openDynamicComponent() {
		const dialogRef = this._hlmDialogService.open(SelectUser, {
			context: {
				users: this._users,
			},
			contentClass: 'sm:!max-w-[750px]',
		});

		dialogRef.closed$.subscribe((user) => {
			if (user) {
				console.log('Selected user:', user);
			}
		});
	}
}

@Component({
	selector: 'spartan-dynamic-content',
	imports: [HlmDialogHeader, HlmDialogTitle, HlmDialogDescription, ...HlmTableImports],
	host: {
		class: 'flex flex-col gap-4',
	},
	template: `
		<hlm-dialog-header>
			<h3 hlmDialogTitle>Select user</h3>
			<p hlmDialogDescription>Click a row to select a user.</p>
		</hlm-dialog-header>

		<table hlmTable class="w-full">
			<tr hlmTr>
				<th hlmTh>Name</th>
				<th hlmTh>Email</th>
				<th hlmTh>Phone</th>
			</tr>
			@for (user of _users; track user.name) {
				<tr hlmTr (click)="selectUser(user)" class="cursor-pointer">
					<td hlmTd truncate class="font-medium">{{ user.name }}</td>
					<td hlmTd>{{ user.email }}</td>
					<td hlmTd>{{ user.phone }}</td>
				</tr>
			}
		</table>
	`,
})
class SelectUser {
	private readonly _dialogRef = inject<BrnDialogRef<ExampleUser>>(BrnDialogRef);
	private readonly _dialogContext = injectBrnDialogContext<{ users: ExampleUser[] }>();

	protected readonly _users = this._dialogContext.users;

	public selectUser(user: ExampleUser) {
		this._dialogRef.close(user);
	}
}

/**
 * You can dynamically open a dialog with a component rendered as the content. The dialog context
 * can be injected into the dynamic component using the provided `injectBrnDialogContext` function.
 *
 * Note
 *
 * Avoid using the `<hlm-dialog-content>` tag when your dialog relies on dynamic content. Using it
 * in this case can cause the dialog to repeatedly render itself in a loop. The tag is meant to
 * wrap static content for the dialog, but with a dynamic component, the component automatically
 * acts as the wrapper.
 */
export const DynamicComponent = meta.story({
	decorators: [moduleMetadata({ imports: [DialogDynamicPreview] })],
	render: () => ({
		template: `
			<spartan-dialog-dynamic-component-preview />
		`,
	}),
});

// It uses `viewChild()`, which only a component can: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-dialog-close-preview',
	imports: [HlmDialogImports, HlmLabelImports, HlmButtonImports],
	template: `
		<hlm-dialog #dialogRef>
			<button id="edit-profile" hlmDialogTrigger hlmBtn>Open</button>
			<hlm-dialog-content class="sm:max-w-[425px]" *hlmDialogPortal="let ctx">
				<hlm-dialog-header>
					<h3 hlmDialogTitle>Dialog</h3>
				</hlm-dialog-header>
				<div class="grid gap-4 py-4">
					<div class="flex items-center justify-between gap-4">
						<label hlmLabel>Close dialog by directive</label>
						<button hlmBtn hlmDialogClose>Close</button>
					</div>
					<div class="flex items-center justify-between gap-4">
						<label hlmLabel>Close dialog by reference</label>
						<button hlmBtn (click)="dialogRef.close({})">Close</button>
					</div>
					<div class="flex items-center justify-between gap-4">
						<label hlmLabel>Close dialog by viewchild reference</label>
						<button hlmBtn (click)="closeDialog()">Close</button>
					</div>
				</div>
			</hlm-dialog-content>
		</hlm-dialog>
	`,
})
class DialogClosePreview {
	public readonly viewchildDialogRef = viewChild(BrnDialog);

	closeDialog() {
		this.viewchildDialogRef()?.close({});
	}
}

/**
 * You can close the dialog by using a directive, a template reference, or a viewchild/contentchild
 * reference to the dialog.
 */
export const CloseDialog = meta.story({
	decorators: [moduleMetadata({ imports: [DialogClosePreview] })],
	render: () => ({
		template: `
			<spartan-dialog-close-preview />
		`,
	}),
});
