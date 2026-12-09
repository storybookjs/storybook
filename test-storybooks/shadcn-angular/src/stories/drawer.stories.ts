import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDrawer, HlmDrawerImports } from '@spartan-ng/helm/drawer';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A dialog that slides in from the bottom of the screen. Designed after the macOS/iOS bottom sheet
 * pattern.
 */
const meta = preview.meta({
	title: 'Components/Drawer',
	component: HlmDrawer,
	decorators: [
		moduleMetadata({
			imports: [HlmDrawerImports, HlmButtonImports, HlmFieldImports, HlmInputImports],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-drawer>
				<button id="edit-profile" hlmDrawerTrigger hlmBtn variant="outline">Open Drawer</button>
				<hlm-drawer-content *hlmDrawerPortal="let ctx">
					<hlm-drawer-header>
						<h3 hlmDrawerTitle>Edit Profile</h3>
						<p hlmDrawerDescription>Make changes to your profile here. Click save when you're done.</p>
					</hlm-drawer-header>
					<hlm-field-group class="px-4">
						<hlm-field>
							<label hlmFieldLabel for="name">Name</label>
							<input hlmInput id="name" value="Pedro Duarte" />
						</hlm-field>
						<hlm-field>
							<label hlmFieldLabel for="username">Username</label>
							<input hlmInput id="username" value="peduarte" />
						</hlm-field>
					</hlm-field-group>
					<hlm-drawer-footer>
						<button hlmBtn type="submit">Save Changes</button>
						<button hlmDrawerClose hlmBtn variant="outline">Cancel</button>
					</hlm-drawer-footer>
				</hlm-drawer-content>
			</hlm-drawer>
		`,
	}),
});

/**
 * You can change the direction the drawer slides in from using the `direction` input on the
 * trigger.
 */
export const Direction = meta.story({
	render: () => ({
		template: `
			<hlm-drawer>
				<div class="flex flex-wrap gap-2">
					<button id="bottom" hlmDrawerTrigger direction="bottom" hlmBtn variant="outline">Bottom</button>
					<button id="top" hlmDrawerTrigger direction="top" hlmBtn variant="outline">Top</button>
					<button id="left" hlmDrawerTrigger direction="left" hlmBtn variant="outline">Left</button>
					<button id="right" hlmDrawerTrigger direction="right" hlmBtn variant="outline">Right</button>
				</div>
				<hlm-drawer-content *hlmDrawerPortal="let ctx">
					<hlm-drawer-header>
						<h3 hlmDrawerTitle>Edit profile</h3>
						<p hlmDrawerDescription>Make changes to your profile here. Click save when you're done.</p>
					</hlm-drawer-header>
					<div class="px-4">
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua.
						</p>
						<p class="mb-4 leading-normal">
							Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et
							dolore magna aliqua.
						</p>
					</div>
					<hlm-drawer-footer>
						<button hlmBtn>Save changes</button>
						<button hlmBtn variant="outline" hlmDrawerClose>Cancel</button>
					</hlm-drawer-footer>
				</hlm-drawer-content>
			</hlm-drawer>
		`,
	}),
});

/**
 * Drawers can be nested within each other to create multi-step or drill-down experiences. Use a
 * nested `hlm-drawer` inside the content of another drawer.
 */
export const Nested = meta.story({
	render: () => ({
		template: `
			<hlm-drawer>
				<button hlmDrawerTrigger hlmBtn variant="outline">Open Drawer</button>
				<hlm-drawer-content *hlmDrawerPortal="let ctx">
					<hlm-drawer-header>
						<h3 hlmDrawerTitle>Profile Settings</h3>
						<p hlmDrawerDescription>Manage your account settings.</p>
					</hlm-drawer-header>
					<div class="px-4">
						<p class="mb-4 leading-normal">This is the first drawer. You can open another drawer on top of this one.</p>
						<hlm-drawer>
							<button hlmDrawerTrigger hlmBtn variant="outline">Open Nested</button>
							<hlm-drawer-content *hlmDrawerPortal="let nestedCtx">
								<hlm-drawer-header>
									<h3 hlmDrawerTitle>Nested Drawer</h3>
									<p hlmDrawerDescription>This drawer is nested inside the first one.</p>
								</hlm-drawer-header>
								<div class="px-4">
									<p class="mb-4 leading-normal">Nested drawers allow you to layer content without losing context.</p>
								</div>
								<hlm-drawer-footer>
									<button hlmDrawerClose hlmBtn variant="outline">Close</button>
								</hlm-drawer-footer>
							</hlm-drawer-content>
						</hlm-drawer>
					</div>
					<hlm-drawer-footer>
						<button hlmDrawerClose hlmBtn variant="outline">Close</button>
					</hlm-drawer-footer>
				</hlm-drawer-content>
			</hlm-drawer>
		`,
	}),
});
