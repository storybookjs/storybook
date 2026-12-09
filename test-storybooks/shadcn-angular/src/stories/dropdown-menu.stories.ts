import { signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideBell,
	lucideBuilding2,
	lucideCreditCard,
	lucideLogOut,
	lucideMail,
	lucideMessageSquare,
	lucidePencil,
	lucideSettings,
	lucideShare,
	lucideTrash2,
	lucideUndo2,
	lucideUser,
	lucideWallet,
} from '@ng-icons/lucide';
import { MenuSide } from '@spartan-ng/brain/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports, HlmDropdownMenuTrigger } from '@spartan-ng/helm/dropdown-menu';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * Displays a menu to the user — such as a set of actions or functions — triggered by a button.
 */
const meta = preview.meta({
	title: 'Components/Dropdown',
	component: HlmDropdownMenuTrigger,
	decorators: [
		moduleMetadata({
			imports: [HlmDropdownMenuImports, HlmButtonImports, NgIcon],
			providers: [
				provideIcons({ lucideBell,
				lucideBuilding2,
				lucideCreditCard,
				lucideLogOut,
				lucideMail,
				lucideMessageSquare,
				lucidePencil,
				lucideSettings,
				lucideShare,
				lucideTrash2,
				lucideUndo2,
				lucideUser,
				lucideWallet }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu" align="start">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-40">
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>My Account</hlm-dropdown-menu-label>
						<button hlmDropdownMenuItem>
							Profile
							<hlm-dropdown-menu-shortcut>⇧⌘P</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Billing
							<hlm-dropdown-menu-shortcut>⌘B</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Settings
							<hlm-dropdown-menu-shortcut>⌘S</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							Team
							<hlm-dropdown-menu-shortcut>⌘B</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem side="right" align="start" [hlmDropdownMenuSubTrigger]="invite">
							Invite Users
							<hlm-dropdown-menu-item-sub-indicator />
						</button>
						<button hlmDropdownMenuItem>
							New Team
							<hlm-dropdown-menu-shortcut>⌘+T</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>GitHub</button>
						<button hlmDropdownMenuItem>Support</button>
						<button hlmDropdownMenuItem disabled>API</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>
						Log out
						<hlm-dropdown-menu-shortcut>⇧⌘Q</hlm-dropdown-menu-shortcut>
					</button>
				</hlm-dropdown-menu>
			</ng-template>

			<ng-template #invite>
				<hlm-dropdown-menu-sub>
					<button hlmDropdownMenuItem>Email</button>
					<button hlmDropdownMenuItem>Message</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>More...</button>
				</hlm-dropdown-menu-sub>
			</ng-template>
		`,
	}),
});

export const Basic = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu" align="start">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>My Account</hlm-dropdown-menu-label>
						<button hlmDropdownMenuItem>Profile</button>
						<button hlmDropdownMenuItem>Billing</button>
						<button hlmDropdownMenuItem>Settings</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>GitHub</button>
						<button hlmDropdownMenuItem>Support</button>
						<button hlmDropdownMenuItem disabled>API</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Submenu = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu" align="start">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>Team</button>
						<button hlmDropdownMenuItem [hlmDropdownMenuSubTrigger]="invite" side="right" align="start">
							Invite users
							<hlm-dropdown-menu-item-sub-indicator />
						</button>
						<button hlmDropdownMenuItem>
							New Team
							<hlm-dropdown-menu-shortcut>⌘+T</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>

			<ng-template #invite>
				<hlm-dropdown-menu-sub>
					<button hlmDropdownMenuItem>Email</button>
					<button hlmDropdownMenuItem>Message</button>
					<button hlmDropdownMenuItem [hlmDropdownMenuSubTrigger]="moreOptions" side="right" align="start">
						More options
						<hlm-dropdown-menu-item-sub-indicator />
					</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Advanced...</button>
				</hlm-dropdown-menu-sub>
			</ng-template>

			<ng-template #moreOptions>
				<hlm-dropdown-menu-sub>
					<button hlmDropdownMenuItem>Calendly</button>
					<button hlmDropdownMenuItem>Slack</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Webhook</button>
				</hlm-dropdown-menu-sub>
			</ng-template>
		`,
	}),
});

export const Shortcuts = meta.story({
	render: () => ({
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu" align="start">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>My Account</hlm-dropdown-menu-label>
						<button hlmDropdownMenuItem>
							Profile
							<hlm-dropdown-menu-shortcut>⇧⌘P</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Billing
							<hlm-dropdown-menu-shortcut>⌘B</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Settings
							<hlm-dropdown-menu-shortcut>⌘S</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							Log out
							<hlm-dropdown-menu-shortcut>⇧⌘Q</hlm-dropdown-menu-shortcut>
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
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu" align="start">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu>
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideUser" />
							Profile
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideCreditCard" />
							Billing
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideSettings" />
							Settings
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem variant="destructive">
							<ng-icon name="lucideLogOut" />
							Log out
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Checkboxes = meta.story({
	render: () => ({
		props: {
			statusBar: signal(true),
			activityBar: signal(false),
			panel: signal(false),
		},
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-40">
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>Appearance</hlm-dropdown-menu-label>

						<button hlmDropdownMenuCheckbox [checked]="statusBar()" (triggered)="statusBar.set(!statusBar())">
							Status Bar
							<hlm-dropdown-menu-checkbox-indicator />
						</button>

						<button
							hlmDropdownMenuCheckbox
							disabled
							[checked]="activityBar()"
							(triggered)="activityBar.set(!activityBar())"
						>
							Activity Bar
							<hlm-dropdown-menu-checkbox-indicator />
						</button>

						<button hlmDropdownMenuCheckbox [checked]="panel()" (triggered)="panel.set(!panel())">
							Panel
							<hlm-dropdown-menu-checkbox-indicator />
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const CheckboxesIcons = meta.story({
	render: () => ({
		props: {
			email: signal(true),
			sms: signal(false),
			push: signal(true),
		},
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-52">
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>Notification Preferences</hlm-dropdown-menu-label>

						<button hlmDropdownMenuCheckbox [checked]="email()" (triggered)="email.set(!email())">
							<ng-icon name="lucideMail" />
							Email notifications
							<hlm-dropdown-menu-checkbox-indicator />
						</button>

						<button hlmDropdownMenuCheckbox [checked]="sms()" (triggered)="sms.set(!sms())">
							<ng-icon name="lucideMessageSquare" />
							SMS notifications
							<hlm-dropdown-menu-checkbox-indicator />
						</button>

						<button hlmDropdownMenuCheckbox [checked]="push()" (triggered)="push.set(!push())">
							<ng-icon name="lucideBell" />
							Push notifications
							<hlm-dropdown-menu-checkbox-indicator />
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const RadioGroup = meta.story({
	render: () => ({
		props: {
			position: signal<MenuSide>('bottom'),
		},
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu">Open</button>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-32">
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>Panel Position</hlm-dropdown-menu-label>
						@let p = position();
						<button hlmDropdownMenuRadio [checked]="p === 'top'" (triggered)="position.set('top')">
							Top
							<hlm-dropdown-menu-radio-indicator />
						</button>
						<button hlmDropdownMenuRadio [checked]="p === 'bottom'" (triggered)="position.set('bottom')">
							Bottom
							<hlm-dropdown-menu-radio-indicator />
						</button>
						<button hlmDropdownMenuRadio [checked]="p === 'right'" (triggered)="position.set('right')">
							Right
							<hlm-dropdown-menu-radio-indicator />
						</button>
						<button hlmDropdownMenuRadio [checked]="p === 'left'" (triggered)="position.set('left')">
							Left
							<hlm-dropdown-menu-radio-indicator />
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const RadioGroupIcons = meta.story({
	render: () => ({
		props: {
			payment: signal<'card' | 'paypal' | 'bank'>('card'),
		},
		template: `
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu">Payment Method</button>

			<ng-template #menu>
				<hlm-dropdown-menu class="w-56">
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>Select Payment Method</hlm-dropdown-menu-label>
						@let p = payment();
						<button hlmDropdownMenuRadio [checked]="p === 'card'" (triggered)="payment.set('card')">
							<ng-icon name="lucideCreditCard" />
							Credit Card
							<hlm-dropdown-menu-radio-indicator />
						</button>
						<button hlmDropdownMenuRadio [checked]="p === 'paypal'" (triggered)="payment.set('paypal')">
							<ng-icon name="lucideWallet" />
							PayPal
							<hlm-dropdown-menu-radio-indicator />
						</button>
						<button hlmDropdownMenuRadio [checked]="p === 'bank'" (triggered)="payment.set('bank')">
							<ng-icon name="lucideBuilding2" />
							Bank Transfer
							<hlm-dropdown-menu-radio-indicator />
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
			<button hlmBtn variant="outline" [hlmDropdownMenuTrigger]="menu" align="start">Action</button>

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
							<ng-icon name="lucideTrash2" />
							Delete
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Stateful = meta.story({
	render: () => ({
		props: {
			statusBar: signal(true),
			activityBar: signal(false),
			panel: signal(false),
			reset() {
				this.statusBar.set(false);
				this.panel.set(false);
				this.activityBar.set(false);
				this.selectedPosition = 'Bottom';
			},
		},
		template: `
			<div class="flex w-full items-center justify-center pt-[20%]">
				<button hlmBtn variant="outline" align="center" [hlmDropdownMenuTrigger]="menu">Open</button>
			</div>
			<ng-template #menu>
				<hlm-dropdown-menu class="w-56">
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>Appearance</hlm-dropdown-menu-label>

						<button hlmDropdownMenuCheckbox [checked]="statusBar()" (triggered)="statusBar.set(!statusBar())">
							<hlm-dropdown-menu-checkbox-indicator />
							<span>Status Bar</span>
						</button>

						<button
							hlmDropdownMenuCheckbox
							disabled
							[checked]="activityBar()"
							(triggered)="activityBar.set(!activityBar())"
						>
							<hlm-dropdown-menu-checkbox-indicator />
							<span>Activity Bar</span>
						</button>

						<button hlmDropdownMenuCheckbox [checked]="panel()" (triggered)="panel.set(!panel())">
							<hlm-dropdown-menu-checkbox-indicator />
							<span>Panel</span>
						</button>
					</hlm-dropdown-menu-group>

					<hlm-dropdown-menu-separator />

					<hlm-dropdown-menu-label>Panel Position</hlm-dropdown-menu-label>

					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuRadio [checked]="false" (triggered)="'Bottom' = 'Top'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Top</span>
						</button>
						<button hlmDropdownMenuRadio [checked]="true" (triggered)="'Bottom' = 'Bottom'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Bottom</span>
						</button>
						<button hlmDropdownMenuRadio [checked]="false" (triggered)="'Bottom' = 'Right'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Right</span>
						</button>
						<button hlmDropdownMenuRadio [checked]="false" (triggered)="'Bottom' = 'Left'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Left</span>
						</button>
					</hlm-dropdown-menu-group>

					<hlm-dropdown-menu-separator />

					<button hlmDropdownMenuItem (triggered)="reset()">
						<ng-icon name="lucideUndo2" />
						Reset
					</button>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const PassingContextToMenu = meta.story({
	name: 'Passing context to menu',
	render: () => ({
		props: {
			statusBar: signal(true),
			activityBar: signal(false),
			panel: signal(false),
			reset() {
				this.statusBar.set(false);
				this.panel.set(false);
				this.activityBar.set(false);
				this.selectedPosition = 'Bottom';
			},
		},
		template: `
			<div class="flex w-full items-center justify-center pt-[20%]">
				<button
					hlmBtn
					variant="outline"
					align="center"
					[hlmDropdownMenuTrigger]="menu"
					[hlmDropdownMenuTriggerData]="{ $implicit: { data: 'Context Window Full' } }"
				>
					Open
				</button>
			</div>
			<ng-template #menu let-ctx>
				<hlm-dropdown-menu class="w-56">
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>Context</hlm-dropdown-menu-label>
						<button hlmDropdownMenuItem inset>{{ ctx.data }}</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-group>
						<hlm-dropdown-menu-label>Appearance</hlm-dropdown-menu-label>

						<button hlmDropdownMenuCheckbox [checked]="statusBar()" (triggered)="statusBar.set(!statusBar())">
							<hlm-dropdown-menu-checkbox-indicator />
							<span>Status Bar</span>
						</button>

						<button
							hlmDropdownMenuCheckbox
							disabled
							[checked]="activityBar()"
							(triggered)="activityBar.set(!activityBar())"
						>
							<hlm-dropdown-menu-checkbox-indicator />
							<span>Activity Bar</span>
						</button>

						<button hlmDropdownMenuCheckbox [checked]="panel()" (triggered)="panel.set(!panel())">
							<hlm-dropdown-menu-checkbox-indicator />
							<span>Panel</span>
						</button>
					</hlm-dropdown-menu-group>

					<hlm-dropdown-menu-separator />

					<hlm-dropdown-menu-label>Panel Position</hlm-dropdown-menu-label>

					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuRadio [checked]="false" (triggered)="'Bottom' = 'Top'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Top</span>
						</button>
						<button hlmDropdownMenuRadio [checked]="true" (triggered)="'Bottom' = 'Bottom'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Bottom</span>
						</button>
						<button hlmDropdownMenuRadio [checked]="false" (triggered)="'Bottom' = 'Right'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Right</span>
						</button>
						<button hlmDropdownMenuRadio [checked]="false" (triggered)="'Bottom' = 'Left'">
							<hlm-dropdown-menu-radio-indicator />
							<span>Left</span>
						</button>
					</hlm-dropdown-menu-group>

					<hlm-dropdown-menu-separator />

					<button hlmDropdownMenuItem (triggered)="reset()">
						<ng-icon name="lucideUndo2" />
						Reset
					</button>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});
