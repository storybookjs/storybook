import { signal } from '@angular/core';
import { HlmNumberedPagination, HlmPagination, HlmPaginationImports } from '@spartan-ng/helm/pagination';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Pagination with page navigation, next and previous links. */
const meta = preview.meta({
	title: 'Components/Pagination',
	component: HlmPagination,
	decorators: [
		moduleMetadata({ imports: [HlmPaginationImports, HlmNumberedPagination] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<nav hlmPagination>
				<ul hlmPaginationContent>
					<li hlmPaginationItem>
						<hlm-pagination-previous link="/components/menubar" />
					</li>
					<li hlmPaginationItem>
						<a hlmPaginationLink link="#">1</a>
					</li>
					<li hlmPaginationItem>
						<a hlmPaginationLink link="#" isActive>2</a>
					</li>
					<li hlmPaginationItem>
						<a hlmPaginationLink link="#">3</a>
					</li>
					<li hlmPaginationItem>
						<hlm-pagination-ellipsis />
					</li>
					<li hlmPaginationItem>
						<hlm-pagination-next link="/components/popover" />
					</li>
				</ul>
			</nav>
		`,
	}),
});

export const IconOnlyPreviousNext = meta.story({
	name: 'Icon Only (Previous/Next)',
	render: () => ({
		template: `
			<nav hlmPagination>
				<ul hlmPaginationContent>
					<li hlmPaginationItem>
						<hlm-pagination-previous iconOnly="true" link="/components/menubar" />
					</li>
					<li hlmPaginationItem>
						<a hlmPaginationLink link="#">1</a>
					</li>
					<li hlmPaginationItem>
						<a hlmPaginationLink link="#" isActive>2</a>
					</li>
					<li hlmPaginationItem>
						<a hlmPaginationLink link="#">3</a>
					</li>
					<li hlmPaginationItem>
						<hlm-pagination-ellipsis />
					</li>
					<li hlmPaginationItem>
						<hlm-pagination-next iconOnly="true" link="/components/popover" />
					</li>
				</ul>
			</nav>
		`,
	}),
});

export const AdvancedPagination = meta.story({
	render: () => ({
		props: {
			page: signal(1),
			pageSize: signal(10),
			totalProducts: signal(100),
		},
		template: `
			<hlm-numbered-pagination [(currentPage)]="page" [(itemsPerPage)]="pageSize" [totalItems]="totalProducts()" />
		`,
	}),
});
