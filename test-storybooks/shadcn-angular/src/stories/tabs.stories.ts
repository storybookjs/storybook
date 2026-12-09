import { input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideAppWindow, lucideCode, lucideHome, lucideSearch, lucideSettings } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTabs, HlmTabsImports } from '@spartan-ng/helm/tabs';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A set of layered sections of content—known as tab panels—that are displayed one at a time.
 */
const meta = preview.meta({
	title: 'Components/Tabs',
	component: HlmTabs,
	decorators: [
		moduleMetadata({
			imports: [
				HlmTabsImports,
				HlmCardImports,
				HlmLabelImports,
				HlmInputImports,
				HlmButtonImports,
				NgIcon,
			],
			providers: [provideIcons({ lucideAppWindow, lucideCode, lucideHome, lucideSearch, lucideSettings })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="block w-full max-w-lg">
				<hlm-tabs tab="account" class="w-full">
					<hlm-tabs-list aria-label="tabs example">
						<button hlmTabsTrigger="account">Account</button>
						<button hlmTabsTrigger="password">Password</button>
					</hlm-tabs-list>
					<div hlmTabsContent="account">
						<section hlmCard>
							<div hlmCardHeader>
								<h3 hlmCardTitle>Account</h3>
								<p hlmCardDescription>Make changes to your account here. Click save when you're done.</p>
							</div>
							<p hlmCardContent>
								<label class="my-4 block" hlmLabel>
									Name
									<input class="mt-1.5 w-full" value="Pedro Duarte" hlmInput />
								</label>
								<label class="my-4 block" hlmLabel>
									Username
									<input class="mt-1.5 w-full" placeholder="@peduarte" hlmInput />
								</label>
							</p>
							<div hlmCardFooter>
								<button hlmBtn>Save Changes</button>
							</div>
						</section>
					</div>
					<div hlmTabsContent="password">
						<section hlmCard>
							<div hlmCardHeader>
								<h3 hlmCardTitle>Password</h3>
								<p hlmCardDescription>Change your password here. After saving, you'll be logged out.</p>
							</div>
							<p hlmCardContent>
								<label class="my-4 block" hlmLabel>
									Old Password
									<input class="mt-1.5 w-full" type="password" hlmInput />
								</label>
								<label class="my-4 block" hlmLabel>
									New Password
									<input class="mt-1.5 w-full" type="password" hlmInput />
								</label>
							</p>
							<div hlmCardFooter>
								<button hlmBtn>Save Password</button>
							</div>
						</section>
					</div>
				</hlm-tabs>
			</div>
		`,
	}),
});

export const Vertical = meta.story({
	render: () => ({
		template: `
			<div class="block w-full max-w-lg min-h-[400px]">
				<hlm-tabs tab="account" class="mx-auto flex max-w-3xl flex-row space-x-2" orientation="vertical">
					<hlm-tabs-list aria-label="tabs example">
						<button class="w-full" hlmTabsTrigger="account">Account</button>
						<button class="w-full" hlmTabsTrigger="password">Password</button>
						<button class="w-full" hlmTabsTrigger="danger">Danger Zone</button>
					</hlm-tabs-list>
					<div hlmTabsContent="account">
						<section hlmCard>
							<div hlmCardHeader>
								<h3 hlmCardTitle>Account</h3>
								<p hlmCardDescription>Make changes to your account here. Click save when you're done.</p>
							</div>
							<p hlmCardContent>
								<label class="my-4 block" hlmLabel>
									Name
									<input class="mt-1.5 w-full" value="Pedro Duarte" hlmInput />
								</label>
								<label class="my-4 block" hlmLabel>
									Username
									<input class="mt-1.5 w-full" placeholder="@peduarte" hlmInput />
								</label>
							</p>
							<div hlmCardFooter>
								<button hlmBtn>Save Changes</button>
							</div>
						</section>
					</div>
					<div hlmTabsContent="password">
						<section hlmCard>
							<div hlmCardHeader>
								<h3 hlmCardTitle>Password</h3>
								<p hlmCardDescription>Change your password here. After saving, you'll be logged out.</p>
							</div>
							<p hlmCardContent>
								<label class="my-4 block" hlmLabel>
									Old Password
									<input class="mt-1.5 w-full" type="password" hlmInput />
								</label>
								<label class="my-4 block" hlmLabel>
									New Password
									<input class="mt-1.5 w-full" type="password" hlmInput />
								</label>
							</p>
							<div hlmCardFooter>
								<button hlmBtn>Save Password</button>
							</div>
						</section>
					</div>
					<div hlmTabsContent="danger">
						<section hlmCard>
							<div hlmCardHeader>
								<h3 hlmCardTitle>Delete Account</h3>
								<p hlmCardDescription>Are you sure you want to delete your account? You cannot undo this action.</p>
							</div>
							<div hlmCardFooter>
								<button variant="destructive" hlmBtn>Delete Account</button>
							</div>
						</section>
					</div>
				</hlm-tabs>
			</div>
		`,
	}),
});

export const Basic = meta.story({
	render: () => ({
		template: `
			<hlm-tabs tab="home">
				<hlm-tabs-list>
					<button hlmTabsTrigger="home">Home</button>
					<button hlmTabsTrigger="settings">Settings</button>
				</hlm-tabs-list>
			</hlm-tabs>
		`,
	}),
});

export const Line = meta.story({
	render: () => ({
		template: `
			<hlm-tabs tab="home">
				<hlm-tabs-list variant="line">
					<button hlmTabsTrigger="home">Home</button>
					<button hlmTabsTrigger="settings">Settings</button>
				</hlm-tabs-list>
			</hlm-tabs>
		`,
	}),
});

export const WithIcons = meta.story({
	render: () => ({
		template: `
			<hlm-tabs tab="preview">
				<hlm-tabs-list>
					<button hlmTabsTrigger="preview">
						<ng-icon name="lucideAppWindow" />
						Preview
					</button>
					<button hlmTabsTrigger="code">
						<ng-icon name="lucideCode" />
						Code
					</button>
				</hlm-tabs-list>
			</hlm-tabs>
		`,
	}),
});

export const IconsOnly = meta.story({
	render: () => ({
		template: `
			<hlm-tabs tab="home">
				<hlm-tabs-list>
					<button hlmTabsTrigger="home">
						<ng-icon name="lucideHome" />
					</button>
					<button hlmTabsTrigger="search">
						<ng-icon name="lucideSearch" />
					</button>
					<button hlmTabsTrigger="settings">
						<ng-icon name="lucideSettings" />
					</button>
				</hlm-tabs-list>
			</hlm-tabs>
		`,
	}),
});

export const WithInputAndButton = meta.story({
	name: 'With Input and Button',
	render: () => ({
		template: `
			<hlm-tabs tab="overview">
				<div class="flex items-center gap-4">
					<hlm-tabs-list>
						<button hlmTabsTrigger="overview">Overview</button>
						<button hlmTabsTrigger="analytics">Settings</button>
					</hlm-tabs-list>

					<div class="ml-auto flex items-center gap-2">
						<input hlmInput placeholder="Search..." />
						<button hlmBtn>Action</button>
					</div>
				</div>

				<div hlmTabsContent="overview" class="rounded-lg border p-6">
					View your dashboard metrics and key performance indicators.
				</div>
				<div hlmTabsContent="analytics" class="rounded-lg border p-6">
					Detailed analytics and insights about your data.
				</div>
			</hlm-tabs>
		`,
	}),
});

/**
 * Use `hlmTabsContentLazy` on an `ng-template` inside a tab panel to keep its content out of the
 * DOM until the user navigates to that tab. This is particularly useful when panels trigger
 * network requests or render expensive component trees. The content is created once on first visit
 * and remains alive for subsequent visits.
 */
export const LazyLoading = meta.story({
	render: () => ({
		template: `
			<div class="block w-full max-w-lg">
				<hlm-tabs tab="account" class="w-full">
					<hlm-tabs-list>
						<button hlmTabsTrigger="account">Account</button>
						<button hlmTabsTrigger="password">Password</button>
					</hlm-tabs-list>
					<div hlmTabsContent="account">
						<ng-template hlmTabsContentLazy>
							<section hlmCard>
								<div hlmCardHeader>
									<h3 hlmCardTitle>Account</h3>
									<p hlmCardDescription>This content was lazily loaded when the tab was first activated.</p>
								</div>
								<p hlmCardContent>Account content loaded lazily.</p>
							</section>
						</ng-template>
					</div>
					<div hlmTabsContent="password">
						<ng-template hlmTabsContentLazy>
							<section hlmCard>
								<div hlmCardHeader>
									<h3 hlmCardTitle>Password</h3>
									<p hlmCardDescription>This content was lazily loaded when the tab was first activated.</p>
								</div>
								<p hlmCardContent>Password content loaded lazily.</p>
							</section>
						</ng-template>
					</div>
				</hlm-tabs>
			</div>
		`,
	}),
});

/**
 * Use `hlm-paginated-tabs-list` instead of `hlm-tabs-list` for paginated tabs list with next and
 * previous buttons.
 *
 * Disable pagination with `[disablePagination]="true"` . Hides the pagination buttons and active
 * tab is not scrolled into view.
 *
 * **Padding** styles, applied to the tab list ( `listVariants` ), are **not** taken into account
 * during **keyboard scrolling** . This affects the active tab's scrolling position and
 * next/previous button remain enabled even when the active tab is at the start or end of the tab
 * list.
 */
export const PaginatedTabs = meta.story({
	render: () => ({
		props: {
			activeTab: input('Tab 0'),
		},
		template: `
			<div class="block w-full max-w-lg min-h-[150px]">
				<hlm-tabs [tab]="activeTab()" class="w-full">
					<hlm-paginated-tabs-list>
						<button hlmTabsTrigger="Tab 0">Tab 0</button>
						<button hlmTabsTrigger="Tab 1">Tab 1</button>
						<button hlmTabsTrigger="Tab 2">Tab 2</button>
						<button hlmTabsTrigger="Tab 3">Tab 3</button>
						<button hlmTabsTrigger="Tab 4">Tab 4</button>
						<button hlmTabsTrigger="Tab 5">Tab 5</button>
						<button hlmTabsTrigger="Tab 6">Tab 6</button>
						<button hlmTabsTrigger="Tab 7">Tab 7</button>
						<button hlmTabsTrigger="Tab 8">Tab 8</button>
						<button hlmTabsTrigger="Tab 9">Tab 9</button>
						<button hlmTabsTrigger="Tab 10">Tab 10</button>
						<button hlmTabsTrigger="Tab 11">Tab 11</button>
						<button hlmTabsTrigger="Tab 12">Tab 12</button>
						<button hlmTabsTrigger="Tab 13">Tab 13</button>
						<button hlmTabsTrigger="Tab 14">Tab 14</button>
						<button hlmTabsTrigger="Tab 15">Tab 15</button>
						<button hlmTabsTrigger="Tab 16">Tab 16</button>
						<button hlmTabsTrigger="Tab 17">Tab 17</button>
						<button hlmTabsTrigger="Tab 18">Tab 18</button>
						<button hlmTabsTrigger="Tab 19">Tab 19</button>
						<button hlmTabsTrigger="Tab 20">Tab 20</button>
						<button hlmTabsTrigger="Tab 21">Tab 21</button>
						<button hlmTabsTrigger="Tab 22">Tab 22</button>
						<button hlmTabsTrigger="Tab 23">Tab 23</button>
						<button hlmTabsTrigger="Tab 24">Tab 24</button>
						<button hlmTabsTrigger="Tab 25">Tab 25</button>
						<button hlmTabsTrigger="Tab 26">Tab 26</button>
						<button hlmTabsTrigger="Tab 27">Tab 27</button>
						<button hlmTabsTrigger="Tab 28">Tab 28</button>
						<button hlmTabsTrigger="Tab 29">Tab 29</button>
					</hlm-paginated-tabs-list>
					<div hlmTabsContent="Tab 0">Tab 0</div>
					<div hlmTabsContent="Tab 1">Tab 1</div>
					<div hlmTabsContent="Tab 2">Tab 2</div>
					<div hlmTabsContent="Tab 3">Tab 3</div>
					<div hlmTabsContent="Tab 4">Tab 4</div>
					<div hlmTabsContent="Tab 5">Tab 5</div>
					<div hlmTabsContent="Tab 6">Tab 6</div>
					<div hlmTabsContent="Tab 7">Tab 7</div>
					<div hlmTabsContent="Tab 8">Tab 8</div>
					<div hlmTabsContent="Tab 9">Tab 9</div>
					<div hlmTabsContent="Tab 10">Tab 10</div>
					<div hlmTabsContent="Tab 11">Tab 11</div>
					<div hlmTabsContent="Tab 12">Tab 12</div>
					<div hlmTabsContent="Tab 13">Tab 13</div>
					<div hlmTabsContent="Tab 14">Tab 14</div>
					<div hlmTabsContent="Tab 15">Tab 15</div>
					<div hlmTabsContent="Tab 16">Tab 16</div>
					<div hlmTabsContent="Tab 17">Tab 17</div>
					<div hlmTabsContent="Tab 18">Tab 18</div>
					<div hlmTabsContent="Tab 19">Tab 19</div>
					<div hlmTabsContent="Tab 20">Tab 20</div>
					<div hlmTabsContent="Tab 21">Tab 21</div>
					<div hlmTabsContent="Tab 22">Tab 22</div>
					<div hlmTabsContent="Tab 23">Tab 23</div>
					<div hlmTabsContent="Tab 24">Tab 24</div>
					<div hlmTabsContent="Tab 25">Tab 25</div>
					<div hlmTabsContent="Tab 26">Tab 26</div>
					<div hlmTabsContent="Tab 27">Tab 27</div>
					<div hlmTabsContent="Tab 28">Tab 28</div>
					<div hlmTabsContent="Tab 29">Tab 29</div>
				</hlm-tabs>
			</div>
		`,
	}),
});
