import { Component, computed, inject, numberAttribute, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
	HlmNumberedPagination,
	HlmNumberedPaginationQueryParams,
	HlmPagination,
	HlmPaginationImports,
} from '@spartan-ng/helm/pagination';
import { moduleMetadata } from '@storybook/angular-vite';
import { map } from 'rxjs/operators';

import preview from '../../.storybook/preview';

// QueryParams. It uses `inject()` and `toSignal()`, which only a component can: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-pagination-query-params',
	imports: [HlmPaginationImports],
	template: `
		<nav hlmPagination>
			<ul hlmPaginationContent>
				@if (currentPage() > 1) {
					<li hlmPaginationItem>
						<hlm-pagination-previous link="." [queryParams]="{ page: currentPage() - 1 }" queryParamsHandling="merge" />
					</li>
				}
				@for (page of pages; track 'page_' + page) {
					<li hlmPaginationItem>
						<a
							hlmPaginationLink
							[link]="currentPage() !== page ? '.' : undefined"
							[queryParams]="{ page }"
							queryParamsHandling="merge"
							[isActive]="currentPage() === page"
						>
							{{ page }}
						</a>
					</li>
				}

				@if (currentPage() < pages[pages.length - 1]) {
					<li hlmPaginationItem>
						<hlm-pagination-next link="." [queryParams]="{ page: currentPage() + 1 }" queryParamsHandling="merge" />
					</li>
				}
			</ul>
		</nav>
	`,
})
class PaginationQueryParams {
	private readonly _route = inject(ActivatedRoute);

	/**
	 * Alternative would be to enable `withComponentInputBinding` in `provideRouter`.
	 * Than you can bind `input` signal to the query param.
	 *
	 * ```ts
	 * pageQuery = input<number, NumberInput>(1, {
	 *   alias: 'page',
	 *   transform: (value) => numberAttribute(value, 1),
	 * });
	 * ```
	 *
	 * This can replace `_pageQuery` and `currentPage` computed property.
	 */
	private readonly _pageQuery = toSignal(
		this._route.queryParamMap.pipe(
			map((params) => {
				const pageQuery = params.get('page');
				return pageQuery ? numberAttribute(pageQuery, 1) : undefined;
			}),
		),
	);

	public readonly currentPage = computed(() => this._pageQuery() ?? 1);

	public pages = [1, 2, 3, 4];
}

// AdvancedPaginationQueryParams. It uses `inject()` and `toSignal()`, which only a component can: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-pagination-advanced-query-params',
	imports: [HlmNumberedPaginationQueryParams],
	template: `
		<hlm-numbered-pagination-query-params
			[currentPage]="page()"
			[(itemsPerPage)]="pageSize"
			[totalItems]="totalProducts()"
		/>
	`,
})
class PaginationAdvancedQuery {
	private readonly _route = inject(ActivatedRoute);

	/**
	 * Alternative would be to enable `withComponentInputBinding` in `provideRouter`.
	 * Than you can bind `input` signal to the query param.
	 *
	 * ```ts
	 * pageQuery = input<number, NumberInput>(1, {
	 *   alias: 'page',
	 *   transform: (value) => numberAttribute(value, 1),
	 * });
	 * ```
	 *
	 * This can replace `_pageQuery` and `page` computed property.
	 */
	private readonly _pageQuery = toSignal(
		this._route.queryParamMap.pipe(
			map((params) => {
				const pageQuery = params.get('page');
				return pageQuery ? numberAttribute(pageQuery, 1) : undefined;
			}),
		),
	);
	public readonly page = computed(() => this._pageQuery() ?? 1);
	public readonly pageSize = signal(10);
	public readonly totalProducts = signal(100);
}

/** Pagination with page navigation, next and previous links. */
const meta = preview.meta({
	title: 'Components/Pagination',
	component: HlmPagination,
	decorators: [
		moduleMetadata({
			imports: [
				HlmPaginationImports,
				PaginationQueryParams,
				HlmNumberedPagination,
				PaginationAdvancedQuery,
			],
		}),
	],
});

export const Demo = meta.story(() => ({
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
}));

export const QueryParams = meta.story(() => ({
	template: `
		<spartan-pagination-query-params />
	`,
}));

export const IconOnlyPreviousNext = meta.story(() => ({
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
}));

export const AdvancedPagination = meta.story(() => ({
	props: {
		page: signal(1),
		pageSize: signal(10),
		totalProducts: signal(100),
	},
	template: `
		<hlm-numbered-pagination [(currentPage)]="page" [(itemsPerPage)]="pageSize" [totalItems]="totalProducts()" />
	`,
}));

/**
 * Use `hlm-numbered-pagination-query-params` instead of `hlm-numbered-pagination` to synchronize
 * pagination state with query params.
 */
export const AdvancedPaginationQueryParams = meta.story(() => ({
	template: `
		<spartan-pagination-advanced-query-params />
	`,
}));
