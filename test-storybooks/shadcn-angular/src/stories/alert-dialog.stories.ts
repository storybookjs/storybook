import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBluetooth, lucideCircleFadingPlus, lucideTrash2 } from '@ng-icons/lucide';
import { HlmAlertDialog, HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A modal dialog that interrupts the user with important content and expects a response. */
const meta = preview.meta({
	title: 'Components/Alert Dialog',
	component: HlmAlertDialog,
	decorators: [
		moduleMetadata({
			imports: [HlmAlertDialogImports, HlmButtonImports, NgIcon, HlmDropdownMenuImports],
			providers: [provideIcons({ lucideBluetooth, lucideCircleFadingPlus, lucideTrash2 })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-alert-dialog>
				<button hlmAlertDialogTrigger hlmBtn variant="outline">Show Dialog</button>
				<hlm-alert-dialog-content *hlmAlertDialogPortal="let ctx">
					<hlm-alert-dialog-header>
						<h2 hlmAlertDialogTitle>Are you absolutely sure?</h2>
						<p hlmAlertDialogDescription>
							This action cannot be undone. This will permanently delete your account from our servers.
						</p>
					</hlm-alert-dialog-header>
					<hlm-alert-dialog-footer>
						<button hlmAlertDialogCancel>Cancel</button>
						<button hlmAlertDialogAction>Continue</button>
					</hlm-alert-dialog-footer>
				</hlm-alert-dialog-content>
			</hlm-alert-dialog>
		`,
	}),
});

/** Use the `size="sm"` prop to make the alert dialog smaller. */
export const Small = meta.story({
	render: () => ({
		template: `
			<hlm-alert-dialog>
				<button hlmAlertDialogTrigger hlmBtn variant="outline">Show Dialog</button>
				<hlm-alert-dialog-content *hlmAlertDialogPortal="let ctx" size="sm">
					<hlm-alert-dialog-header>
						<h2 hlmAlertDialogTitle>Allow accessory to connect?</h2>
						<p hlmAlertDialogDescription>Do you want to allow the USB accessory to connect to this device?</p>
					</hlm-alert-dialog-header>
					<hlm-alert-dialog-footer>
						<button hlmAlertDialogCancel>Don't allow</button>
						<button hlmAlertDialogAction>Allow</button>
					</hlm-alert-dialog-footer>
				</hlm-alert-dialog-content>
			</hlm-alert-dialog>
		`,
	}),
});

/**
 * Use the `hlm-alert-dialog-media` component to add a media element such as an icon or image to
 * the alert dialog.
 */
export const Media = meta.story({
	render: () => ({
		template: `
			<hlm-alert-dialog>
				<button hlmAlertDialogTrigger hlmBtn variant="outline">Share Project</button>
				<hlm-alert-dialog-content *hlmAlertDialogPortal="let ctx">
					<hlm-alert-dialog-header>
						<hlm-alert-dialog-media>
							<ng-icon name="lucideCircleFadingPlus" />
						</hlm-alert-dialog-media>
						<h2 hlmAlertDialogTitle>Share this project?</h2>
						<p hlmAlertDialogDescription>Anyone with the link will be able to view and edit this project.</p>
					</hlm-alert-dialog-header>
					<hlm-alert-dialog-footer>
						<button hlmAlertDialogCancel>Cancel</button>
						<button hlmAlertDialogAction>Share</button>
					</hlm-alert-dialog-footer>
				</hlm-alert-dialog-content>
			</hlm-alert-dialog>
		`,
	}),
});

/**
 * Use the `size="sm"` prop to make the alert dialog smaller and the `hlm-alert-dialog-media`
 * component to add a media element such as an icon or image to the alert dialog.
 */
export const SmallWithMedia = meta.story({
	name: 'Small with Media',
	render: () => ({
		template: `
			<hlm-alert-dialog>
				<button hlmAlertDialogTrigger hlmBtn variant="outline">Show Dialog</button>
				<hlm-alert-dialog-content *hlmAlertDialogPortal="let ctx" size="sm">
					<hlm-alert-dialog-header>
						<hlm-alert-dialog-media>
							<ng-icon name="lucideBluetooth" />
						</hlm-alert-dialog-media>
						<h2 hlmAlertDialogTitle>Allow accessory to connect?</h2>
						<p hlmAlertDialogDescription>Do you want to allow the USB accessory to connect to this device?</p>
					</hlm-alert-dialog-header>
					<hlm-alert-dialog-footer>
						<button hlmAlertDialogCancel>Don't allow</button>
						<button hlmAlertDialogAction>Allow</button>
					</hlm-alert-dialog-footer>
				</hlm-alert-dialog-content>
			</hlm-alert-dialog>
		`,
	}),
});

/**
 * Use `hlmAlertDialogAction` with the `variant="destructive"` prop to indicate a destructive
 * action.
 */
export const Destructive = meta.story({
	render: () => ({
		template: `
			<hlm-alert-dialog>
				<button hlmAlertDialogTrigger hlmBtn variant="destructive">Delete Chat</button>
				<hlm-alert-dialog-content *hlmAlertDialogPortal="let ctx" size="sm">
					<hlm-alert-dialog-header>
						<hlm-alert-dialog-media
							class="bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-destructive"
						>
							<ng-icon name="lucideTrash2" />
						</hlm-alert-dialog-media>
						<h2 hlmAlertDialogTitle>Delete chat?</h2>
						<p hlmAlertDialogDescription>
							This will permanently delete this chat conversation. View
							<a href="#">Settings</a>
							to delete any memories saved during this chat.
						</p>
					</hlm-alert-dialog-header>
					<hlm-alert-dialog-footer>
						<button hlmAlertDialogCancel>Cancel</button>
						<button hlmAlertDialogAction variant="destructive">Delete</button>
					</hlm-alert-dialog-footer>
				</hlm-alert-dialog-content>
			</hlm-alert-dialog>
		`,
	}),
});

/**
 * Use `hlmAlertDialogTriggerFor` on a menu item to open an alert dialog from a dropdown menu.
 */
export const DropdownMenu = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu">Open Menu</button>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Edit</button>
						<button hlmDropdownMenuItem>Share</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem variant="destructive" [hlmAlertDialogTriggerFor]="deleteDialog">Delete</button>
				</hlm-dropdown-menu>
			</ng-template>

			<hlm-alert-dialog #deleteDialog="hlmAlertDialog">
				<hlm-alert-dialog-content *hlmAlertDialogPortal="let ctx">
					<hlm-alert-dialog-header>
						<h2 hlmAlertDialogTitle>Are you absolutely sure?</h2>
						<p hlmAlertDialogDescription>This action cannot be undone. This will permanently delete this item.</p>
					</hlm-alert-dialog-header>
					<hlm-alert-dialog-footer>
						<button hlmAlertDialogCancel>Cancel</button>
						<button hlmAlertDialogAction variant="destructive">Delete</button>
					</hlm-alert-dialog-footer>
				</hlm-alert-dialog-content>
			</hlm-alert-dialog>
		`,
	}),
});
