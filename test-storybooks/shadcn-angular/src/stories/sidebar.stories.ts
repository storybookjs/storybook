import { Component, ViewEncapsulation, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideBadgeCheck,
	lucideBell,
	lucideBookOpen,
	lucideBot,
	lucideCalendar,
	lucideChartPie,
	lucideChevronDown,
	lucideChevronRight,
	lucideChevronUp,
	lucideChevronsUpDown,
	lucideCreditCard,
	lucideEllipsis,
	lucideFolder,
	lucideFrame,
	lucideGalleryVerticalEnd,
	lucideHouse,
	lucideInbox,
	lucideLifeBuoy,
	lucideLogOut,
	lucideMap,
	lucidePlus,
	lucideSearch,
	lucideSend,
	lucideSettings,
	lucideSettings2,
	lucideShare,
	lucideSparkles,
	lucideSquareTerminal,
	lucideTrash2,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmSidebarImports, HlmSidebarService, HlmSidebarWrapper } from '@spartan-ng/helm/sidebar';
import { HlmToasterImports } from '@spartan-ng/helm/sonner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A composable, themeable and customizable sidebar component. */
const meta = preview.meta({
	title: 'Components/Sidebar',
	component: HlmSidebarWrapper,
	decorators: [
		moduleMetadata({
			imports: [
				HlmSidebarImports,
				NgIcon,
				HlmDropdownMenuImports,
				HlmCollapsibleImports,
				HlmToasterImports,
			],
			providers: [
				provideIcons({ lucideCalendar,
				lucideChartPie,
				lucideChevronDown,
				lucideChevronRight,
				lucideChevronUp,
				lucideEllipsis,
				lucideFrame,
				lucideHouse,
				lucideInbox,
				lucideLifeBuoy,
				lucideMap,
				lucidePlus,
				lucideSearch,
				lucideSend,
				lucideSettings }),
			],
		}),
	],
});

// It uses `inject()`, which only a component can: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-sidebar-collapsable-icons',
	imports: [HlmSidebarImports, HlmCollapsibleImports, RouterLink, HlmAvatarImports, HlmDropdownMenuImports, NgIcon],
	providers: [
		provideIcons({
			lucideFrame,
			lucideChartPie,
			lucideMap,
			lucideLifeBuoy,
			lucideSend,
			lucideGalleryVerticalEnd,
			lucideChevronsUpDown,
			lucideSquareTerminal,
			lucideBot,
			lucideBookOpen,
			lucideSettings2,
			lucideChevronRight,
			lucideSparkles,
			lucideBadgeCheck,
			lucideCreditCard,
			lucideBell,
			lucideLogOut,
			lucideEllipsis,
			lucideFolder,
			lucideShare,
			lucideTrash2,
		}),
	],
	encapsulation: ViewEncapsulation.None,
	styleUrl: '../lib/sidebar-default.css',
	template: `
		<div hlmSidebarWrapper>
			<hlm-sidebar collapsible="icon">
				<hlm-sidebar-header>
					<ul hlmSidebarMenu>
						<li hlmSidebarMenuItem>
							<button hlmSidebarMenuButton size="lg">
								<div
									class="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg"
								>
									<ng-icon name="lucideGalleryVerticalEnd" />
								</div>
								<div class="grid flex-1 text-left text-sm leading-tight">
									<span class="truncate font-medium">Acme Inc</span>
									<span class="truncate text-xs">Enterprise</span>
								</div>
								<ng-icon name="lucideChevronsUpDown" class="ml-auto" />
							</button>
						</li>
					</ul>
				</hlm-sidebar-header>
				<hlm-sidebar-content>
					<hlm-sidebar-group>
						<div hlmSidebarGroupLabel>Platform</div>
						<ul hlmSidebarMenu>
							@for (item of _platforms; track $index) {
								<hlm-collapsible [expanded]="item.isActive ?? false" class="group/collapsible">
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton hlmCollapsibleTrigger>
											<ng-icon [name]="item.icon" />
											{{ item.title }}
											<ng-icon
												name="lucideChevronRight"
												class="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90"
											/>
										</button>

										<hlm-collapsible-content>
											<ul hlmSidebarMenuSub>
												@for (subItem of item.items; track $index) {
													<li hlmSidebarMenuSubItem>
														<a hlmSidebarMenuSubButton [routerLink]="subItem.url">{{ subItem.title }}</a>
													</li>
												}
											</ul>
										</hlm-collapsible-content>
									</li>
								</hlm-collapsible>
							}
						</ul>
					</hlm-sidebar-group>
					<hlm-sidebar-group class="group-data-[collapsible=icon]:hidden">
						<div hlmSidebarGroupLabel>Projects</div>
						<ul hlmSidebarMenu>
							@for (project of _projects; track $index) {
								<li hlmSidebarMenuItem>
									<a hlmSidebarMenuButton [routerLink]="project.url">
										<ng-icon [name]="project.icon" />
										{{ project.name }}
									</a>
									<button
										hlmSidebarMenuAction
										showOnHover
										[hlmDropdownMenuTrigger]="projectMenu"
										[hlmDropdownMenuTriggerData]="{ $implicit: { project } }"
										[side]="_menuSide()"
										[align]="_menuAlign()"
									>
										<ng-icon name="lucideEllipsis" />
										<span class="sr-only">More</span>
									</button>
								</li>
							}
							<li hlmSidebarMenuItem>
								<button hlmSidebarMenuButton>
									<ng-icon name="lucideEllipsis" />
									More
								</button>
							</li>
						</ul>
					</hlm-sidebar-group>

					<ng-template #projectMenu let-ctx>
						<hlm-dropdown-menu class="w-48">
							<hlm-dropdown-menu-group>
								<hlm-dropdown-menu-label>{{ ctx.project.name }}</hlm-dropdown-menu-label>
							</hlm-dropdown-menu-group>
							<hlm-dropdown-menu-separator />
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideFolder" />
								View Project
							</button>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideShare" />
								Share Project
							</button>
							<hlm-dropdown-menu-separator />
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideTrash2" />
								Delete Project
							</button>
						</hlm-dropdown-menu>
					</ng-template>
				</hlm-sidebar-content>
				<hlm-sidebar-footer>
					<ul hlmSidebarMenu>
						<li hlmSidebarMenuItem>
							<button
								hlmSidebarMenuButton
								size="lg"
								[hlmDropdownMenuTrigger]="avatarMenu"
								[side]="_menuSide()"
								align="end"
							>
								<hlm-avatar class="rounded-lg">
									<img src="/assets/avatar.png" alt="spartan" hlmAvatarImage />
									<span class="rounded-lg bg-[#FD005B] text-white" hlmAvatarFallback>RG</span>
								</hlm-avatar>
								<div class="grid flex-1 text-left text-sm leading-tight">
									<span class="truncate font-medium">spartan</span>
									<span class="truncate text-xs">hello@spartan.com</span>
								</div>
								<ng-icon name="lucideChevronsUpDown" class="ml-auto text-base" />
							</button>
						</li>
					</ul>

					<ng-template #avatarMenu>
						<hlm-dropdown-menu class="min-w-56 rounded-lg">
							<hlm-dropdown-menu-label>
								<div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
									<hlm-avatar class="rounded-lg">
										<img src="/assets/avatar.png" alt="spartan" hlmAvatarImage />
										<span class="rounded-lg bg-[#FD005B] text-white" hlmAvatarFallback>RG</span>
									</hlm-avatar>
									<div class="grid flex-1 text-left text-sm leading-tight">
										<span class="truncate font-medium">spartan</span>
										<span class="truncate text-xs">hello@spartan.com</span>
									</div>
								</div>
							</hlm-dropdown-menu-label>
							<hlm-dropdown-menu-separator />
							<hlm-dropdown-menu-group>
								<button hlmDropdownMenuItem>
									<ng-icon name="lucideSparkles" />
									Upgrade to Pro
								</button>
							</hlm-dropdown-menu-group>
							<hlm-dropdown-menu-separator />
							<hlm-dropdown-menu-group>
								<button hlmDropdownMenuItem>
									<ng-icon name="lucideBadgeCheck" />
									Account
								</button>
								<button hlmDropdownMenuItem>
									<ng-icon name="lucideCreditCard" />
									Billing
								</button>
								<button hlmDropdownMenuItem>
									<ng-icon name="lucideBell" />
									Notifications
								</button>
							</hlm-dropdown-menu-group>
							<hlm-dropdown-menu-separator />
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideLogOut" />
								Log out
							</button>
						</hlm-dropdown-menu>
					</ng-template>
				</hlm-sidebar-footer>
			</hlm-sidebar>
			<main hlmSidebarInset>
				<header class="flex h-12 items-center justify-between px-4">
					<button hlmSidebarTrigger><span class="sr-only"></span></button>
				</header>
				<div class="flex flex-1 flex-col gap-4 p-4 pt-0">
					<div class="grid auto-rows-min gap-4 md:grid-cols-3">
						<div class="bg-muted/50 aspect-video rounded-xl"></div>
						<div class="bg-muted/50 aspect-video rounded-xl"></div>
						<div class="bg-muted/50 aspect-video rounded-xl"></div>
					</div>
					<div class="bg-muted/50 min-h-screen flex-1 rounded-xl md:min-h-min"></div>
				</div>
			</main>
		</div>
	`,
})
export default class SidebarCollapsableIconsPage {
	private readonly _sidebarService = inject(HlmSidebarService);
	protected readonly _menuSide = computed(() => (this._sidebarService.isMobile() ? 'top' : 'right'));
	protected readonly _menuAlign = computed(() => (this._sidebarService.isMobile() ? 'end' : 'start'));
	protected readonly _platforms = [
		{
			title: 'Playground',
			url: '.',
			icon: 'lucideSquareTerminal',
			isActive: true,
			items: [
				{
					title: 'History',
					url: '.',
				},
				{
					title: 'Starred',
					url: '.',
				},
				{
					title: 'Settings',
					url: '.',
				},
			],
		},
		{
			title: 'Models',
			url: '.',
			icon: 'lucideBot',
			items: [
				{
					title: 'Genesis',
					url: '.',
				},
				{
					title: 'Explorer',
					url: '.',
				},
				{
					title: 'Quantum',
					url: '.',
				},
			],
		},
		{
			title: 'Documentation',
			url: '.',
			icon: 'lucideBookOpen',
			items: [
				{
					title: 'Introduction',
					url: '.',
				},
				{
					title: 'Get Started',
					url: '.',
				},
				{
					title: 'Tutorials',
					url: '.',
				},
				{
					title: 'Changelog',
					url: '.',
				},
			],
		},
		{
			title: 'Settings',
			url: '.',
			icon: 'lucideSettings2',
			items: [
				{
					title: 'General',
					url: '.',
				},
				{
					title: 'Team',
					url: '.',
				},
				{
					title: 'Billing',
					url: '.',
				},
				{
					title: 'Limits',
					url: '.',
				},
			],
		},
	];

	protected readonly _projects = [
		{
			name: 'Design Engineering',
			url: '.',
			icon: 'lucideFrame',
		},
		{
			name: 'Sales & Marketing',
			url: '.',
			icon: 'lucideChartPie',
		},
		{
			name: 'Travel',
			url: '.',
			icon: 'lucideMap',
		},
	];
}

export const Demo = meta.story({
	decorators: [moduleMetadata({ imports: [SidebarCollapsableIconsPage] })],
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<spartan-sidebar-collapsable-icons />
		`,
	}),
});

/** You should see something like this: */
export const YouveCreatedYourFirstSidebar = meta.story({
	name: 'You\'ve created your first sidebar.',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupLabel>Application</div>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<li hlmSidebarMenuItem>
										<a hlmSidebarMenuButton>
											<ng-icon name="lucideHouse" />
											<span>Home</span>
										</a>
									</li>
									<li hlmSidebarMenuItem>
										<a hlmSidebarMenuButton>
											<ng-icon name="lucideInbox" />
											<span>Inbox</span>
										</a>
									</li>
									<li hlmSidebarMenuItem>
										<a hlmSidebarMenuButton>
											<ng-icon name="lucideCalendar" />
											<span>Calendar</span>
										</a>
									</li>
									<li hlmSidebarMenuItem>
										<a hlmSidebarMenuButton>
											<ng-icon name="lucideSearch" />
											<span>Search</span>
										</a>
									</li>
									<li hlmSidebarMenuItem>
										<a hlmSidebarMenuButton>
											<ng-icon name="lucideSettings" />
											<span>Settings</span>
										</a>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * Use the `HlmSidebarHeader` component to add a **sticky header** at the top of your sidebar. This
 * is useful for branding, application titles, or quick-access navigation.
 */
export const HlmSidebarHeader = meta.story({
	name: 'HlmSidebarHeader',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarHeader>
						<ul hlmSidebarMenu>
							<li hlmSidebarMenuItem>
								<button hlmSidebarMenuButton [hlmDropdownMenuTrigger]="menu">
									Select Workspace
									<ng-icon name="lucideChevronDown" class="ml-auto" />
								</button>
								<ng-template #menu>
									<hlm-dropdown-menu class="w-60">
										<button hlmDropdownMenuItem>Acme Inc</button>
										<button hlmDropdownMenuItem>Acme Corp.</button>
									</hlm-dropdown-menu>
								</ng-template>
							</li>
						</ul>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * Use the `HlmSidebarFooter` component to add a **sticky footer** at the bottom of your sidebar.
 * This is useful for secondary actions, user profile information, or app settings.
 */
export const HlmSidebarFooter = meta.story({
	name: 'HlmSidebarFooter',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarHeader></div>
					<div hlmSidebarContent></div>
					<div hlmSidebarFooter>
						<ul hlmSidebarMenu>
							<li hlmSidebarMenuItem>
								<button hlmSidebarMenuButton [hlmDropdownMenuTrigger]="menu">
									Select Workspace
									<ng-icon name="lucideChevronUp" class="ml-auto" />
								</button>
								<ng-template #menu>
									<hlm-dropdown-menu class="w-60">
										<button hlmDropdownMenuItem>Account</button>
										<button hlmDropdownMenuItem>Billing</button>
										<button hlmDropdownMenuItem>Sign out</button>
									</hlm-dropdown-menu>
								</ng-template>
							</li>
						</ul>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * Use the `HlmSidebarGroup` component to create a **section** within the sidebar. A `SidebarGroup`
 * is composed of:
 *
 * - `HlmSidebarGroupLabel` – the section label or title.
 * - `HlmSidebarGroupContent` – the main body of the group, usually containing links or menu items.
 * - `HlmSidebarGroupAction` (optional) – a button or action element associated with the group,
 *   e.g. "Add" or "Settings".
 */
export const HlmSidebarGroup = meta.story({
	name: 'HlmSidebarGroup',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupLabel>Help</div>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<li hlmSidebarMenuItem>
										<a hlmSidebarMenuButton>
											<ng-icon name="lucideLifeBuoy" />
											<span>Support</span>
										</a>
									</li>
									<li hlmSidebarMenuItem>
										<a hlmSidebarMenuButton>
											<ng-icon name="lucideSend" />
											<span>Feedback</span>
										</a>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/** To make a `HlmSidebarGroup` collapsible, wrap it in a `HlmCollapsible` */
export const CollapsableHlmSidebarGroup = meta.story({
	name: 'Collapsable HlmSidebarGroup',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<hlm-collapsible [expanded]="true" class="group/collapsible">
							<div hlmSidebarGroup>
								<button
									hlmCollapsibleTrigger
									hlmSidebarGroupLabel
									class="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-sm"
								>
									Help
									<ng-icon
										hlm
										name="lucideChevronDown"
										class="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-180"
									/>
								</button>
								<hlm-collapsible-content>
									<div hlmSidebarGroupContent>
										<ul hlmSidebarMenu>
											<li hlmSidebarMenuItem>
												<a hlmSidebarMenuButton>
													<ng-icon name="lucideLifeBuoy" />
													<span>Support</span>
												</a>
											</li>
											<li hlmSidebarMenuItem>
												<a hlmSidebarMenuButton>
													<ng-icon name="lucideSend" />
													<span>Feedback</span>
												</a>
											</li>
										</ul>
									</div>
								</hlm-collapsible-content>
							</div>
						</hlm-collapsible>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * Use the `HlmSidebarGroupAction` component to add an action button to the `HlmSidebarGroup` .
 */
export const HlmSidebarGroupAction = meta.story({
	name: 'HlmSidebarGroupAction',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		props: {
			_onAddProject(): void {
				toast.info('You clicked the group action!');
			},
		},
		template: `
			<hlm-toaster />
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupLabel>Projects</div>
							<button hlmSidebarGroupAction title="Add Project" (click)="_onAddProject()">
								<ng-icon name="lucidePlus" />
								<span class="sr-only">Add Project</span>
							</button>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideFrame" />
											<span>Design Engineering</span>
										</button>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideChartPie" />
											<span>Sales & Marketing</span>
										</button>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideMap" />
											<span>Travel</span>
										</button>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * The `HlmSidebarMenu` component is used for building a menu inside a `HlmSidebarGroup` . It is
 * composed of the following parts:
 *
 * - `HlmSidebarMenuItem` – A single menu entry within the menu.
 * - `HlmSidebarMenuButton` – A clickable button or link inside a menu item.
 * - `HlmSidebarMenuAction` – An optional action (e.g., context menu, settings) for the menu item.
 * - `HlmSidebarMenuSub` – A nested submenu within a menu item.
 *
 * Here's an example of a `HlmSidebarMenu` component rendering a list of projects.
 */
export const HlmSidebarMenu = meta.story({
	name: 'HlmSidebarMenu',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupLabel>Projects</div>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideFrame" />
											<span>Design Engineering</span>
										</button>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideChartPie" />
											<span>Sales &amp; Marketing</span>
										</button>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideMap" />
											<span>Travel</span>
										</button>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideLifeBuoy" />
											<span>Support</span>
										</button>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideSend" />
											<span>Feedback</span>
										</button>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/** Here's an example of a `HlmSidebarMenuAction` component rendering a `HlmMenu` . */
export const DropdownMenu = meta.story({
	name: 'DropdownMenu',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupLabel>Projects</div>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideFrame" />
											<span>Design Engineering</span>
										</button>
										<button hlmSidebarMenuAction [hlmDropdownMenuTrigger]="menu" side="right" align="start">
											<ng-icon name="lucideEllipsis" />
											<span class="sr-only">More</span>
										</button>

										<ng-template #menu>
											<hlm-dropdown-menu>
												<button hlmDropdownMenuItem>Edit Project</button>
												<button hlmDropdownMenuItem>Delete Project</button>
											</hlm-dropdown-menu>
										</ng-template>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideChartPie" />
											<span>Sales &amp; Marketing</span>
										</button>
										<button hlmSidebarMenuAction [hlmDropdownMenuTrigger]="menu" side="right" align="start">
											<ng-icon name="lucideEllipsis" />
											<span class="sr-only">More</span>
										</button>

										<ng-template #menu>
											<hlm-dropdown-menu>
												<button hlmDropdownMenuItem>Edit Project</button>
												<button hlmDropdownMenuItem>Delete Project</button>
											</hlm-dropdown-menu>
										</ng-template>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideMap" />
											<span>Travel</span>
										</button>
										<button hlmSidebarMenuAction [hlmDropdownMenuTrigger]="menu" side="right" align="start">
											<ng-icon name="lucideEllipsis" />
											<span class="sr-only">More</span>
										</button>

										<ng-template #menu>
											<hlm-dropdown-menu>
												<button hlmDropdownMenuItem>Edit Project</button>
												<button hlmDropdownMenuItem>Delete Project</button>
											</hlm-dropdown-menu>
										</ng-template>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideLifeBuoy" />
											<span>Support</span>
										</button>
										<button hlmSidebarMenuAction [hlmDropdownMenuTrigger]="menu" side="right" align="start">
											<ng-icon name="lucideEllipsis" />
											<span class="sr-only">More</span>
										</button>

										<ng-template #menu>
											<hlm-dropdown-menu>
												<button hlmDropdownMenuItem>Edit Project</button>
												<button hlmDropdownMenuItem>Delete Project</button>
											</hlm-dropdown-menu>
										</ng-template>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideSend" />
											<span>Feedback</span>
										</button>
										<button hlmSidebarMenuAction [hlmDropdownMenuTrigger]="menu" side="right" align="start">
											<ng-icon name="lucideEllipsis" />
											<span class="sr-only">More</span>
										</button>

										<ng-template #menu>
											<hlm-dropdown-menu>
												<button hlmDropdownMenuItem>Edit Project</button>
												<button hlmDropdownMenuItem>Delete Project</button>
											</hlm-dropdown-menu>
										</ng-template>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * The `HlmSidebarMenuSub` component is used to render a submenu within a `HlmSidebarMenu` .
 *
 * Use `HlmSidebarMenuSubItem` and `HlmSidebarMenuSubButton` to render a submenu item.
 */
export const HlmMenuSub = meta.story({
	name: 'HlmMenuSub',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<span>Getting Started</span>
										</button>
										<ul hlmSidebarMenuSub>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Installation</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Project Structure</span>
												</button>
											</li>
										</ul>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<span>Building Your Application</span>
										</button>
										<ul hlmSidebarMenuSub>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Routing</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Data Fetching</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Rendering</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Caching</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Styling</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Optimizing</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Configuring</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Testing</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Authentication</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Deploying</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Upgrading</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Examples</span>
												</button>
											</li>
										</ul>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<span>API Reference</span>
										</button>
										<ul hlmSidebarMenuSub>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Components</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>File Conventions</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Functions</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>next.config.js Options</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>CLI</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Edge Runtime</span>
												</button>
											</li>
										</ul>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<span>Architecture</span>
										</button>
										<ul hlmSidebarMenuSub>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Accessibility</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Fast Refresh</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Next.js Compiler</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Supported Browsers</span>
												</button>
											</li>
											<li hlmSidebarMenuSubItem>
												<button hlmSidebarMenuSubButton class="w-full">
													<span>Turbopack</span>
												</button>
											</li>
										</ul>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * To make a `HlmSidebarMenu` component collapsible, wrap it and the HlmSidebarMenuSub components
 * in a `HlmCollapsible` .
 */
export const CollapsableHlmSidebarSubMenu = meta.story({
	name: 'Collapsable HlmSidebarSubMenu',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<hlm-collapsible [expanded]="true" class="group/collapsible">
										<li hlmSidebarMenuItem>
											<button
												hlmCollapsibleTrigger
												hlmSidebarMenuButton
												class="flex w-full items-center justify-between"
											>
												<span>Getting Started</span>
												<ng-icon
													name="lucideChevronRight"
													class="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90"
													hlm
												/>
											</button>
											<hlm-collapsible-content>
												<ul hlmSidebarMenuSub>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Installation</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Project Structure</span>
														</button>
													</li>
												</ul>
											</hlm-collapsible-content>
										</li>
									</hlm-collapsible>
									<hlm-collapsible [expanded]="false" class="group/collapsible">
										<li hlmSidebarMenuItem>
											<button
												hlmCollapsibleTrigger
												hlmSidebarMenuButton
												class="flex w-full items-center justify-between"
											>
												<span>Building Your Application</span>
												<ng-icon
													name="lucideChevronRight"
													class="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90"
													hlm
												/>
											</button>
											<hlm-collapsible-content>
												<ul hlmSidebarMenuSub>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Routing</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Data Fetching</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Rendering</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Caching</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Styling</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Optimizing</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Configuring</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Testing</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Authentication</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Deploying</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Upgrading</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Examples</span>
														</button>
													</li>
												</ul>
											</hlm-collapsible-content>
										</li>
									</hlm-collapsible>
									<hlm-collapsible [expanded]="false" class="group/collapsible">
										<li hlmSidebarMenuItem>
											<button
												hlmCollapsibleTrigger
												hlmSidebarMenuButton
												class="flex w-full items-center justify-between"
											>
												<span>API Reference</span>
												<ng-icon
													name="lucideChevronRight"
													class="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90"
													hlm
												/>
											</button>
											<hlm-collapsible-content>
												<ul hlmSidebarMenuSub>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Components</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>File Conventions</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Functions</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>next.config.js Options</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>CLI</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Edge Runtime</span>
														</button>
													</li>
												</ul>
											</hlm-collapsible-content>
										</li>
									</hlm-collapsible>
									<hlm-collapsible [expanded]="false" class="group/collapsible">
										<li hlmSidebarMenuItem>
											<button
												hlmCollapsibleTrigger
												hlmSidebarMenuButton
												class="flex w-full items-center justify-between"
											>
												<span>Architecture</span>
												<ng-icon
													name="lucideChevronRight"
													class="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90"
													hlm
												/>
											</button>
											<hlm-collapsible-content>
												<ul hlmSidebarMenuSub>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Accessibility</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Fast Refresh</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Next.js Compiler</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Supported Browsers</span>
														</button>
													</li>
													<li hlmSidebarMenuSubItem>
														<button hlmSidebarMenuSubButton class="w-full">
															<span>Turbopack</span>
														</button>
													</li>
												</ul>
											</hlm-collapsible-content>
										</li>
									</hlm-collapsible>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});

/**
 * The `HlmSidebarMenuBadge` component is used to render a badge within a `HlmSidebarMenuItem` .
 */
export const HlmSidebarMenuBadge = meta.story({
	name: 'HlmSidebarMenuBadge',
	parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
	render: () => ({
		template: `
			<div hlmSidebarWrapper>
				<hlm-sidebar>
					<div hlmSidebarContent>
						<div hlmSidebarGroup>
							<div hlmSidebarGroupLabel>Projects</div>
							<div hlmSidebarGroupContent>
								<ul hlmSidebarMenu>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideFrame" />
											<span>Design Engineering</span>
										</button>
										<div hlmSidebarMenuBadge>24</div>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideChartPie" />
											<span>Sales &amp; Marketing</span>
										</button>
										<div hlmSidebarMenuBadge>12</div>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideMap" />
											<span>Travel</span>
										</button>
										<div hlmSidebarMenuBadge>3</div>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideLifeBuoy" />
											<span>Support</span>
										</button>
										<div hlmSidebarMenuBadge>21</div>
									</li>
									<li hlmSidebarMenuItem>
										<button hlmSidebarMenuButton>
											<ng-icon name="lucideSend" />
											<span>Feedback</span>
										</button>
										<div hlmSidebarMenuBadge>8</div>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</hlm-sidebar>
				<main hlmSidebarInset>
					<header class="flex h-12 items-center justify-between px-4">
						<button hlmSidebarTrigger><span class="sr-only"></span></button>
					</header>
				</main>
			</div>
		`,
	}),
});
