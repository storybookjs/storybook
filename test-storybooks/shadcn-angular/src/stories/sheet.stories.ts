import { ChangeDetectionStrategy, Component, viewChild } from '@angular/core';
import { BrnSheet } from '@spartan-ng/brain/sheet';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSheet, HlmSheetImports } from '@spartan-ng/helm/sheet';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * Extends the Dialog component to display content that complements the main content of the screen.
 */
const meta = preview.meta({
	title: 'Components/Sheet',
	component: HlmSheet,
	decorators: [
		moduleMetadata({
			imports: [
				HlmSheetImports,
				HlmFieldImports,
				HlmButtonImports,
				HlmInputImports,
				HlmDropdownMenuImports,
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-sheet side="right">
				<button id="edit-profile" hlmSheetTrigger hlmBtn variant="outline">Open</button>
				<hlm-sheet-content *hlmSheetPortal="let ctx">
					<hlm-sheet-header>
						<h3 hlmSheetTitle>Edit Profile</h3>
						<p hlmSheetDescription>Make changes to your profile here. Click save when you're done.</p>
					</hlm-sheet-header>
					<hlm-field-group class="px-4">
						<hlm-field>
							<label hlmFieldLabel for="name">Name</label>
							<input hlmInput id="name" value="Pedro Duarte" />
						</hlm-field>
						<hlm-field>
							<label hlmFieldLabel for="username">Username</label>
							<input hlmInput id="username" value="@peduarte" />
						</hlm-field>
					</hlm-field-group>
					<hlm-sheet-footer>
						<button hlmBtn type="submit">Save Changes</button>
						<button hlmSheetClose hlmBtn variant="outline">Close</button>
					</hlm-sheet-footer>
				</hlm-sheet-content>
			</hlm-sheet>
		`,
	}),
});

export const Side = meta.story({
	render: () => ({
		template: `
			<hlm-sheet>
				<div class="flex flex-wrap gap-2">
					<button id="top" hlmSheetTrigger side="top" hlmBtn variant="outline">Top</button>
					<button id="right" hlmSheetTrigger side="right" hlmBtn variant="outline">Right</button>
					<button id="bottom" hlmSheetTrigger side="bottom" hlmBtn variant="outline">Bottom</button>
					<button id="left" hlmSheetTrigger side="left" hlmBtn variant="outline">Left</button>
				</div>
				<hlm-sheet-content *hlmSheetPortal="let ctx" class="data-[side=bottom]:max-h-[50vh] data-[side=top]:max-h-[50vh]">
					<hlm-sheet-header>
						<h3 hlmSheetTitle>Edit profile</h3>
						<p hlmSheetDescription>Make changes to your profile here. Click save when you're done.</p>
					</hlm-sheet-header>
					<div class="no-scrollbar overflow-y-auto px-4">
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
					<hlm-sheet-footer>
						<button hlmBtn>Save changes</button>
						<button hlmBtn variant="outline" hlmSheetClose>Cancel</button>
					</hlm-sheet-footer>
				</hlm-sheet-content>
			</hlm-sheet>
		`,
	}),
});

export const NoClose = meta.story({
	render: () => ({
		template: `
			<hlm-sheet side="right">
				<button variant="outline" hlmSheetTrigger hlmBtn>Open</button>
				<hlm-sheet-content *hlmSheetPortal="let ctx" [showCloseButton]="false">
					<hlm-sheet-header>
						<h3 hlmSheetTitle>No Close Button</h3>
						<p hlmSheetDescription>
							This sheet doesn't have a close button in the top-right corner. Click outside to close.
						</p>
					</hlm-sheet-header>
				</hlm-sheet-content>
			</hlm-sheet>
		`,
	}),
});

/** You can adjust the size of the sheet by adding CSS classes to `hlm-sheet-content` . */
export const Size = meta.story({
	render: () => ({
		template: `
			<hlm-sheet side="right">
				<button id="edit-profile" variant="outline" hlmSheetTrigger hlmBtn>Open</button>
				<hlm-sheet-content *hlmSheetPortal="let ctx" class="w-[400px] sm:w-[540px] sm:max-w-none">
					<hlm-sheet-header>
						<h3 hlmSheetTitle>Edit Profile</h3>
						<p hlmSheetDescription>Make changes to your profile here. Click save when you're done.</p>
					</hlm-sheet-header>
					<hlm-field-group class="px-4">
						<hlm-field>
							<label hlmFieldLabel for="name">Name</label>
							<input hlmInput id="name" value="Pedro Duarte" />
						</hlm-field>
						<hlm-field>
							<label hlmFieldLabel for="username">Username</label>
							<input hlmInput id="username" value="@peduarte" />
						</hlm-field>
					</hlm-field-group>
					<hlm-sheet-footer>
						<button hlmBtn type="submit">Save Changes</button>
					</hlm-sheet-footer>
				</hlm-sheet-content>
			</hlm-sheet>
		`,
	}),
});

// It uses `viewChild()`, which only a component can: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-sheet-close-preview',
	imports: [HlmSheetImports, HlmButtonImports, HlmLabelImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<hlm-sheet #sheetRef side="right">
			<button id="edit-profile" variant="outline" hlmSheetTrigger hlmBtn>Open</button>
			<hlm-sheet-content *hlmSheetPortal="let ctx">
				<hlm-sheet-header>
					<h3 hlmSheetTitle>Sheet</h3>
				</hlm-sheet-header>
				<div class="grid flex-1 auto-rows-min gap-6 px-4">
					<div class="grid gap-3">
						<label hlmLabel>Close sheet by directive</label>
						<button hlmBtn hlmSheetClose>Close</button>
					</div>
					<div class="grid gap-3">
						<label hlmLabel>Close sheet by reference</label>
						<button hlmBtn (click)="sheetRef.close({})">Close</button>
					</div>
					<div class="grid gap-3">
						<label hlmLabel>Close sheet by viewChild reference</label>
						<button hlmBtn (click)="closeSheet()">Close</button>
					</div>
				</div>
			</hlm-sheet-content>
		</hlm-sheet>
	`,
})
class SheetClosePreview {
	public readonly viewChildSheetRef = viewChild(BrnSheet);

	closeSheet() {
		this.viewChildSheetRef()?.close({});
	}
}

export const CloseSheet = meta.story({
	decorators: [moduleMetadata({ imports: [SheetClosePreview] })],
	render: () => ({
		template: `
			<spartan-sheet-close-preview />
		`,
	}),
});

/**
 * Declare the `hlm-sheet` outside of the dropdown's `ng-template` and open it from a menu item
 * with `sheet.open()` . Nesting the sheet inside the template destroys it when the dropdown
 * closes, which breaks the open animation.
 */
export const OpenFromDropdown = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu">Options</button>

			<!-- Keep the sheet outside the dropdown's ng-template so closing the menu does not destroy it. -->
			<hlm-sheet #sheet="hlmSheet" side="right">
				<hlm-sheet-content *hlmSheetPortal="let ctx">
					<hlm-sheet-header>
						<h3 hlmSheetTitle>Edit Profile</h3>
						<p hlmSheetDescription>Make changes to your profile here. Click save when you're done.</p>
					</hlm-sheet-header>
					<hlm-sheet-footer>
						<button hlmBtn type="submit">Save Changes</button>
						<button hlmSheetClose hlmBtn variant="outline">Close</button>
					</hlm-sheet-footer>
				</hlm-sheet-content>
			</hlm-sheet>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-40">
					<button hlmDropdownMenuItem (click)="sheet.open()">Edit Profile</button>
					<button hlmDropdownMenuItem>Duplicate</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Delete</button>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});
