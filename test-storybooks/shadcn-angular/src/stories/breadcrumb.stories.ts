import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideSlash } from '@ng-icons/lucide';
import { HlmBreadcrumb, HlmBreadcrumbImports } from '@spartan-ng/helm/breadcrumb';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays the path to the current resource using a hierarchy of links. */
const meta = preview.meta({
	title: 'Components/Breadcrumb',
	component: HlmBreadcrumb,
	decorators: [
		moduleMetadata({
			imports: [HlmBreadcrumbImports, HlmDropdownMenuImports, NgIcon],
			providers: [provideIcons({ lucideChevronDown, lucideSlash })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<nav hlmBreadcrumb>
				<ol hlmBreadcrumbList>
					<li hlmBreadcrumbItem>
						<a hlmBreadcrumbLink link="/">Home</a>
					</li>
					<li hlmBreadcrumbSeparator></li>
					<li hlmBreadcrumbItem>
						<button [hlmDropdownMenuTrigger]="breadcrumbDropdown">
							<hlm-breadcrumb-ellipsis />
							<span class="sr-only">Toggle menu</span>
						</button>
						<ng-template #breadcrumbDropdown>
							<hlm-dropdown-menu>
								<button hlmDropdownMenuItem id="document">
									<span>Documentation</span>
								</button>
								<button hlmDropdownMenuItem id="themes">
									<span>Themes</span>
								</button>
								<button hlmDropdownMenuItem id="github">
									<span>Github</span>
								</button>
							</hlm-dropdown-menu>
						</ng-template>
					</li>
					<li hlmBreadcrumbSeparator></li>
					<li hlmBreadcrumbItem>
						<a hlmBreadcrumbLink link="/components">Components</a>
					</li>
					<li hlmBreadcrumbSeparator></li>
					<li hlmBreadcrumbItem>
						<span hlmBreadcrumbPage>Breadcrumb</span>
					</li>
				</ol>
			</nav>
		`,
	}),
});

/**
 * Use a custom component as `children` for `HlmBreadcrumbSeparator` to create a custom separator.
 */
export const CustomSeparator = meta.story({
	name: 'Custom separator',
	render: () => ({
		template: `
			<nav hlmBreadcrumb>
				<ol hlmBreadcrumbList>
					<li hlmBreadcrumbItem>
						<a hlmBreadcrumbLink link="/">Home</a>
					</li>
					<li hlmBreadcrumbSeparator>
						<ng-icon name="lucideSlash" />
					</li>
					<li hlmBreadcrumbItem>
						<a hlmBreadcrumbLink link="/components">Components</a>
					</li>
					<li hlmBreadcrumbSeparator>
						<ng-icon name="lucideSlash" />
					</li>
					<li hlmBreadcrumbItem>
						<span hlmBreadcrumbPage>Breadcrumb</span>
					</li>
				</ol>
			</nav>
		`,
	}),
});

/** You can compose `HlmBreadcrumbItem` for `HlmDropdownMenu` to create a custom separator. */
export const Dropdown = meta.story({
	render: () => ({
		template: `
			<nav hlmBreadcrumb>
				<ol hlmBreadcrumbList>
					<li hlmBreadcrumbItem>
						<a hlmBreadcrumbLink link="/">Home</a>
					</li>
					<li hlmBreadcrumbSeparator>
						<ng-icon name="lucideSlash" />
					</li>
					<li hlmBreadcrumbItem>
						<button class="flex items-center gap-1" [hlmDropdownMenuTrigger]="breadcrumbDropdown">
							Components
							<ng-icon name="lucideChevronDown" />
						</button>
						<ng-template #breadcrumbDropdown>
							<hlm-dropdown-menu>
								<button hlmDropdownMenuItem id="document">
									<span>Documentation</span>
								</button>
								<button hlmDropdownMenuItem id="themes">
									<span>Themes</span>
								</button>
								<button hlmDropdownMenuItem id="github">
									<span>Github</span>
								</button>
							</hlm-dropdown-menu>
						</ng-template>
					</li>
					<li hlmBreadcrumbSeparator>
						<ng-icon name="lucideSlash" />
					</li>
					<li hlmBreadcrumbItem>
						<span hlmBreadcrumbPage>Breadcrumb</span>
					</li>
				</ol>
			</nav>
		`,
	}),
});

/**
 * We provide a `HlmBreadcrumbEllipsis` component to show a collapsed state when the breadcrumb is
 * too long.
 */
export const Collapsed = meta.story({
	render: () => ({
		template: `
			<nav hlmBreadcrumb>
				<ol hlmBreadcrumbList>
					<li hlmBreadcrumbItem>
						<a hlmBreadcrumbLink link="/">Home</a>
					</li>
					<li hlmBreadcrumbSeparator></li>
					<li hlmBreadcrumbItem>
						<hlm-breadcrumb-ellipsis />
					</li>
					<li hlmBreadcrumbSeparator></li>
					<li hlmBreadcrumbItem>
						<a hlmBreadcrumbLink link="/components">Components</a>
					</li>
					<li hlmBreadcrumbSeparator></li>
					<li hlmBreadcrumbItem>
						<span hlmBreadcrumbPage>Breadcrumb</span>
					</li>
				</ol>
			</nav>
		`,
	}),
});
