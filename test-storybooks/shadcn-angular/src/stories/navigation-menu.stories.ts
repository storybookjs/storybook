import { signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideCircle, lucideInfo } from '@ng-icons/lucide';
import { HlmNavigationMenu, HlmNavigationMenuImports } from '@spartan-ng/helm/navigation-menu';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A collection of links for navigating websites */
const meta = preview.meta({
	title: 'Components/Navigation Menu',
	component: HlmNavigationMenu,
	decorators: [
		moduleMetadata({
			imports: [HlmNavigationMenuImports, NgIcon, RouterLink],
			providers: [provideIcons({ lucideCheck, lucideCircle, lucideInfo })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<nav hlmNavigationMenu>
				<ul hlmNavigationMenuList class="flex-wrap">
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Getting started</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="w-96">
								<li>
									<a hlmNavigationMenuLink routerLink="/documentation/introduction">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Introduction</div>
											<div class="text-muted-foreground line-clamp-2">Re-usable components built with Tailwind CSS.</div>
										</div>
									</a>
								</li>

								<li>
									<a hlmNavigationMenuLink routerLink="/documentation/installation">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Installation</div>
											<div class="text-muted-foreground line-clamp-2">
												How to install dependencies and structure your app.
											</div>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink routerLink="/documentation/typography">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Typography</div>
											<div class="text-muted-foreground line-clamp-2">Styles for headings, paragraphs, lists...etc</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<!-- Components Menu -->
					<li hlmNavigationMenuItem class="hidden md:flex">
						<button hlmNavigationMenuTrigger align="center">Components</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid w-[400px] gap-2 md:w-[500px] md:grid-cols-2 lg:w-[600px]">
								<li>
									<a hlmNavigationMenuLink href="/components/alert-dialog">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Alert Dialog</div>
											<div class="text-muted-foreground line-clamp-2">A modal dialog that interrupts the user with important content and expects a response.</div>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/hover-card">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Hover Card</div>
											<div class="text-muted-foreground line-clamp-2">For sighted users to preview content available behind a link.</div>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/progress">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Progress</div>
											<div class="text-muted-foreground line-clamp-2">Displays an indicator showing the completion progress of a task.</div>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/scroll-area">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Scroll Area</div>
											<div class="text-muted-foreground line-clamp-2">Visually or semantically separates content.</div>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tabs">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Tabs</div>
											<div class="text-muted-foreground line-clamp-2">A set of layered content panels displayed one at a time.</div>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tooltip">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Tooltip</div>
											<div class="text-muted-foreground line-clamp-2">A popup that displays information on hover or focus.</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger align="end">With Icon</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideInfo" />
										Backlog
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCircle" />
										To Do
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCheck" />
										Done
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<a hlmNavigationMenuLink href="/documentation/introduction">Docs</a>
					</li>
				</ul>
			</nav>
		`,
	}),
});

export const Vertical = meta.story({
	render: () => ({
		template: `
			<nav hlmNavigationMenu orientation="vertical">
				<ul hlmNavigationMenuList class="w-35 flex-wrap">
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Home</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid gap-2 md:w-[400px] lg:w-[500px] lg:grid-cols-[.75fr_1fr]">
								<li class="row-span-3">
									<a
										hlmNavigationMenuLink
										class="from-muted/50 to-muted flex h-full w-full flex-col justify-end rounded-md bg-linear-to-b p-4 no-underline outline-hidden select-none focus:shadow-md md:p-6"
										href="/"
									>
										<div class="mb-2 text-lg font-medium sm:mt-4">spartan.ng</div>
										<p class="text-muted-foreground text-sm leading-tight">
											Beautifully designed components built with Tailwind CSS.
										</p>
									</a>
								</li>

								<li>
									<a hlmNavigationMenuLink href="/documentation/introduction">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Introduction</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Re-usable components built using Radix UI and Tailwind CSS.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/documentation/installation">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Installation</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												How to install dependencies and structure your app.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/documentation/typography">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Typography</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Styles for headings, paragraphs, lists...etc
											</p>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<!-- Components Menu -->
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Components</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid gap-2 sm:w-[400px] md:w-[500px] md:grid-cols-2 lg:w-[600px]">
								<li>
									<a hlmNavigationMenuLink href="/components/alert-dialog">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Alert Dialog</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A modal dialog that interrupts the user with important content and expects a response.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/hover-card">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Hover Card</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												For sighted users to preview content available behind a link.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/progress">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Progress</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Displays an indicator showing the completion progress of a task.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/scroll-area">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Scroll Area</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Visually or semantically separates content.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tabs">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Tabs</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A set of layered content panels displayed one at a time.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tooltip">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Tooltip</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A popup that displays information on hover or focus.
											</p>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<a hlmNavigationMenuLink class="mx-auto" href="/documentation/introduction">Docs</a>
					</li>

					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>List</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="/components">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Components</div>
											<div class="text-muted-foreground">Browse all components in the library.</div>
										</div>
									</a>
									<a hlmNavigationMenuLink href="/documentation">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Documentation</div>
											<div class="text-muted-foreground">Learn how to use the library.</div>
										</div>
									</a>
									<a hlmNavigationMenuLink href="#">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Blog</div>
											<div class="text-muted-foreground">Read our latest blog posts.</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Simple</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="/components">Components</a>
									<a hlmNavigationMenuLink href="/documentation">Documentation</a>
									<a hlmNavigationMenuLink href="/blocks">Blocks</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>With Icon</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideInfo" />
										Backlog
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCircle" />
										To Do
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCheck" />
										Done
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>
				</ul>
			</nav>
		`,
	}),
});

/**
 * The navigation menu's `value` input can be set to the menu item's `id` to activate it.
 * Declaratively set navigation menu item stays activated until it is hovered or focused out.
 */
export const Controlled = meta.story({
	render: () => ({
		props: {
			_value: signal('home'),
		},
		template: `
			<nav hlmNavigationMenu [(value)]="_value">
				<ul hlmNavigationMenuList class="flex-wrap">
					<li hlmNavigationMenuItem id="home">
						<button hlmNavigationMenuTrigger>Home</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid gap-2 md:w-[400px] lg:w-[500px] lg:grid-cols-[.75fr_1fr]">
								<li class="row-span-3">
									<a
										hlmNavigationMenuLink
										class="from-muted/50 to-muted flex h-full w-full flex-col justify-end rounded-md bg-linear-to-b p-4 no-underline outline-hidden select-none focus:shadow-md md:p-6"
										href="/"
									>
										<div class="mb-2 text-lg font-medium sm:mt-4">spartan.ng</div>
										<p class="text-muted-foreground text-sm leading-tight">
											Beautifully designed components built with Tailwind CSS.
										</p>
									</a>
								</li>

								<li>
									<a hlmNavigationMenuLink href="/documentation/introduction">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Introduction</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Re-usable components built using Radix UI and Tailwind CSS.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/documentation/installation">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Installation</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												How to install dependencies and structure your app.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/documentation/typography">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Typography</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Styles for headings, paragraphs, lists...etc
											</p>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<!-- Components Menu -->
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Components</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid gap-2 sm:w-[400px] md:w-[500px] md:grid-cols-2 lg:w-[600px]">
								<li>
									<a hlmNavigationMenuLink href="/components/alert-dialog">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Alert Dialog</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A modal dialog that interrupts the user with important content and expects a response.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/hover-card">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Hover Card</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												For sighted users to preview content available behind a link.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/progress">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Progress</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Displays an indicator showing the completion progress of a task.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/scroll-area">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Scroll Area</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Visually or semantically separates content.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tabs">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Tabs</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A set of layered content panels displayed one at a time.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tooltip">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Tooltip</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A popup that displays information on hover or focus.
											</p>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<a hlmNavigationMenuLink href="/documentation/introduction">Docs</a>
					</li>

					<li hlmNavigationMenuItem class="hidden md:block">
						<button hlmNavigationMenuTrigger>List</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid w-[300px] gap-4">
								<li>
									<a hlmNavigationMenuLink href="/components">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Components</div>
											<div class="text-muted-foreground">Browse all components in the library.</div>
										</div>
									</a>
									<a hlmNavigationMenuLink href="/documentation">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Documentation</div>
											<div class="text-muted-foreground">Learn how to use the library.</div>
										</div>
									</a>
									<a hlmNavigationMenuLink href="#">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Blog</div>
											<div class="text-muted-foreground">Read our latest blog posts.</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem class="hidden md:block">
						<button hlmNavigationMenuTrigger>Simple</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="/components">Components</a>
									<a hlmNavigationMenuLink href="/documentation">Documentation</a>
									<a hlmNavigationMenuLink href="/blocks">Blocks</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem class="hidden md:block">
						<button hlmNavigationMenuTrigger>With Icon</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideInfo" />
										Backlog
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCircle" />
										To Do
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCheck" />
										Done
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>
				</ul>
			</nav>
		`,
	}),
});

export const Nested = meta.story({
	render: () => ({
		template: `
			<nav hlmNavigationMenu>
				<ul hlmNavigationMenuList class="flex-wrap">
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Root</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<nav hlmNavigationMenu orientation="vertical">
								<ul hlmNavigationMenuList class="w-35 flex-wrap">
									<li hlmNavigationMenuItem class="w-full">
										<button hlmNavigationMenuTrigger class="w-full">Home</button>
										<hlm-navigation-menu-content *hlmNavigationMenuPortal>
											<ul class="grid gap-2 md:w-[400px] lg:w-[500px] lg:grid-cols-[.75fr_1fr]">
												<li class="row-span-3">
													<a
														hlmNavigationMenuLink
														class="from-muted/50 to-muted flex h-full w-full flex-col justify-end rounded-md bg-linear-to-b p-4 no-underline outline-hidden select-none focus:shadow-md md:p-6"
														href="/"
													>
														<div class="mb-2 text-lg font-medium sm:mt-4">spartan.ng</div>
														<p class="text-muted-foreground text-sm leading-tight">
															Beautifully designed components built with Tailwind CSS.
														</p>
													</a>
												</li>

												<li>
													<a hlmNavigationMenuLink href="/documentation/introduction">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Introduction</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																Re-usable components built using Radix UI and Tailwind CSS.
															</p>
														</div>
													</a>
												</li>
												<li>
													<a hlmNavigationMenuLink href="/documentation/installation">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Installation</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																How to install dependencies and structure your app.
															</p>
														</div>
													</a>
												</li>
												<li>
													<a hlmNavigationMenuLink href="/documentation/typography">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Typography</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																Styles for headings, paragraphs, lists...etc
															</p>
														</div>
													</a>
												</li>
											</ul>
										</hlm-navigation-menu-content>
									</li>

									<!-- Components Menu -->
									<li hlmNavigationMenuItem class="w-full">
										<button hlmNavigationMenuTrigger class="w-full">Components</button>
										<hlm-navigation-menu-content *hlmNavigationMenuPortal>
											<ul class="grid gap-2 sm:w-[400px] md:w-[500px] md:grid-cols-2 lg:w-[600px]">
												<li>
													<a hlmNavigationMenuLink href="/components/alert-dialog">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Alert Dialog</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																A modal dialog that interrupts the user with important content and expects a response.
															</p>
														</div>
													</a>
												</li>
												<li>
													<a hlmNavigationMenuLink href="/components/hover-card">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Hover Card</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																For sighted users to preview content available behind a link.
															</p>
														</div>
													</a>
												</li>
												<li>
													<a hlmNavigationMenuLink href="/components/progress">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Progress</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																Displays an indicator showing the completion progress of a task.
															</p>
														</div>
													</a>
												</li>
												<li>
													<a hlmNavigationMenuLink href="/components/scroll-area">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Scroll Area</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																Visually or semantically separates content.
															</p>
														</div>
													</a>
												</li>
												<li>
													<a hlmNavigationMenuLink href="/components/tabs">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Tabs</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																A set of layered content panels displayed one at a time.
															</p>
														</div>
													</a>
												</li>
												<li>
													<a hlmNavigationMenuLink href="/components/tooltip">
														<div class="flex flex-col gap-1 text-sm">
															<div class="text-sm leading-none font-medium">Tooltip</div>
															<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
																A popup that displays information on hover or focus.
															</p>
														</div>
													</a>
												</li>
											</ul>
										</hlm-navigation-menu-content>
									</li>

									<li hlmNavigationMenuItem class="w-full">
										<button hlmNavigationMenuTrigger class="w-full">List</button>
										<hlm-navigation-menu-content *hlmNavigationMenuPortal>
											<ul class="grid w-[300px] gap-4">
												<li>
													<a hlmNavigationMenuLink href="/components">
														<div class="flex flex-col gap-1 text-sm">
															<div class="font-medium">Components</div>
															<div class="text-muted-foreground">Browse all components in the library.</div>
														</div>
													</a>
													<a hlmNavigationMenuLink href="/documentation">
														<div class="flex flex-col gap-1 text-sm">
															<div class="font-medium">Documentation</div>
															<div class="text-muted-foreground">Learn how to use the library.</div>
														</div>
													</a>
													<a hlmNavigationMenuLink href="#">
														<div class="flex flex-col gap-1 text-sm">
															<div class="font-medium">Blog</div>
															<div class="text-muted-foreground">Read our latest blog posts.</div>
														</div>
													</a>
												</li>
											</ul>
										</hlm-navigation-menu-content>
									</li>

									<li hlmNavigationMenuItem class="w-full">
										<button hlmNavigationMenuTrigger class="w-full">Simple</button>
										<hlm-navigation-menu-content *hlmNavigationMenuPortal>
											<ul>
												<li>
													<a hlmNavigationMenuLink href="/components">Components</a>
													<a hlmNavigationMenuLink href="/documentation">Documentation</a>
													<a hlmNavigationMenuLink href="/blocks">Blocks</a>
												</li>
											</ul>
										</hlm-navigation-menu-content>
									</li>

									<li hlmNavigationMenuItem class="w-full">
										<button hlmNavigationMenuTrigger class="w-full">With Icon</button>
										<hlm-navigation-menu-content *hlmNavigationMenuPortal>
											<ul>
												<li>
													<a hlmNavigationMenuLink href="#">
														<ng-icon name="lucideInfo" />
														Backlog
													</a>
													<a hlmNavigationMenuLink href="#">
														<ng-icon name="lucideCircle" />
														To Do
													</a>
													<a hlmNavigationMenuLink href="#">
														<ng-icon name="lucideCheck" />
														Done
													</a>
												</li>
											</ul>
										</hlm-navigation-menu-content>
									</li>
								</ul>
							</nav>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<a hlmNavigationMenuLink href="/documentation/introduction">Docs</a>
					</li>
				</ul>
			</nav>
		`,
	}),
});

/**
 * Set `openOn="click"` to require a click to open the menu initially. Once a menu is open,
 * hovering still switches between menu items.
 */
export const OpenOnClick = meta.story({
	name: 'Open on Click',
	render: () => ({
		template: `
			<nav hlmNavigationMenu openOn="click">
				<ul hlmNavigationMenuList class="flex-wrap">
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Home</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid gap-2 md:w-[400px] lg:w-[500px] lg:grid-cols-[.75fr_1fr]">
								<li class="row-span-3">
									<a
										hlmNavigationMenuLink
										class="from-muted/50 to-muted flex h-full w-full flex-col justify-end rounded-md bg-linear-to-b p-4 no-underline outline-hidden select-none focus:shadow-md md:p-6"
										href="/"
									>
										<div class="mb-2 text-lg font-medium sm:mt-4">spartan.ng</div>
										<p class="text-muted-foreground text-sm leading-tight">
											Beautifully designed components built with Tailwind CSS.
										</p>
									</a>
								</li>

								<li>
									<a hlmNavigationMenuLink href="/documentation/introduction">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Introduction</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Re-usable components built using Radix UI and Tailwind CSS.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/documentation/installation">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Installation</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												How to install dependencies and structure your app.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/documentation/typography">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Typography</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Styles for headings, paragraphs, lists...etc
											</p>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<!-- Components Menu -->
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger>Components</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid gap-2 sm:w-[400px] md:w-[500px] md:grid-cols-2 lg:w-[600px]">
								<li>
									<a hlmNavigationMenuLink href="/components/alert-dialog">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Alert Dialog</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A modal dialog that interrupts the user with important content and expects a response.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/hover-card">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Hover Card</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												For sighted users to preview content available behind a link.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/progress">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Progress</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Displays an indicator showing the completion progress of a task.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/scroll-area">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Scroll Area</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												Visually or semantically separates content.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tabs">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Tabs</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A set of layered content panels displayed one at a time.
											</p>
										</div>
									</a>
								</li>
								<li>
									<a hlmNavigationMenuLink href="/components/tooltip">
										<div class="flex flex-col gap-1 text-sm">
											<div class="text-sm leading-none font-medium">Tooltip</div>
											<p class="text-muted-foreground line-clamp-2 text-sm leading-snug">
												A popup that displays information on hover or focus.
											</p>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<a hlmNavigationMenuLink href="/documentation/introduction">Docs</a>
					</li>

					<li hlmNavigationMenuItem class="hidden md:block">
						<button hlmNavigationMenuTrigger>List</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="grid w-[300px] gap-4">
								<li>
									<a hlmNavigationMenuLink href="/components">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Components</div>
											<div class="text-muted-foreground">Browse all components in the library.</div>
										</div>
									</a>
									<a hlmNavigationMenuLink href="/documentation">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Documentation</div>
											<div class="text-muted-foreground">Learn how to use the library.</div>
										</div>
									</a>
									<a hlmNavigationMenuLink href="#">
										<div class="flex flex-col gap-1 text-sm">
											<div class="font-medium">Blog</div>
											<div class="text-muted-foreground">Read our latest blog posts.</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem class="hidden md:block">
						<button hlmNavigationMenuTrigger>Simple</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="/components">Components</a>
									<a hlmNavigationMenuLink href="/documentation">Documentation</a>
									<a hlmNavigationMenuLink href="/blocks">Blocks</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem class="hidden md:block">
						<button hlmNavigationMenuTrigger>With Icon</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul>
								<li>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideInfo" />
										Backlog
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCircle" />
										To Do
									</a>
									<a hlmNavigationMenuLink href="#">
										<ng-icon name="lucideCheck" />
										Done
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>
				</ul>
			</nav>
		`,
	}),
});

/** Use the `align` input to control how the content aligns relative to the trigger. */
export const Align = meta.story({
	render: () => ({
		template: `
			<nav hlmNavigationMenu>
				<ul hlmNavigationMenuList class="flex-wrap">
					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger align="start">Start</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="w-48">
								<li>
									<a hlmNavigationMenuLink href="/">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Aligned Start</div>
											<div class="text-muted-foreground line-clamp-2">Content aligns to the start of the trigger.</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger align="center">Center</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="w-48">
								<li>
									<a hlmNavigationMenuLink href="/">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Aligned Center</div>
											<div class="text-muted-foreground line-clamp-2">Content aligns to the center of the trigger.</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>

					<li hlmNavigationMenuItem>
						<button hlmNavigationMenuTrigger align="end">End</button>
						<hlm-navigation-menu-content *hlmNavigationMenuPortal>
							<ul class="w-48">
								<li>
									<a hlmNavigationMenuLink href="/">
										<div class="flex flex-col gap-1 text-sm">
											<div class="leading-none font-medium">Aligned End</div>
											<div class="text-muted-foreground line-clamp-2">Content aligns to the end of the trigger.</div>
										</div>
									</a>
								</li>
							</ul>
						</hlm-navigation-menu-content>
					</li>
				</ul>
			</nav>
		`,
	}),
});
