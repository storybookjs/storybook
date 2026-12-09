import type { BooleanInput, NumberInput } from '@angular/cdk/coercion';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Renderer2,
  type Signal,
  afterRenderEffect,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
  numberAttribute,
  untracked,
} from '@angular/core';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmPagination } from './hlm-pagination';
import { HlmPaginationContent } from './hlm-pagination-content';
import { HlmPaginationEllipsis } from './hlm-pagination-ellipsis';
import { HlmPaginationItem } from './hlm-pagination-item';
import { HlmPaginationLink } from './hlm-pagination-link';
import { HlmPaginationNext } from './hlm-pagination-next';
import { HlmPaginationPrevious } from './hlm-pagination-previous';
import { injectHlmPaginationConfig } from './hlm-pagination.token';

let nextId = 0;

@Component({
  selector: 'hlm-numbered-pagination',
  exportAs: 'hlmNumberedPagination',
  imports: [
    HlmPagination,
    HlmPaginationContent,
    HlmPaginationItem,
    HlmPaginationPrevious,
    HlmPaginationNext,
    HlmPaginationLink,
    HlmPaginationEllipsis,
    HlmSelectImports,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-center justify-between gap-2 px-4 py-2">
      <div class="text-muted-foreground flex items-center gap-1 text-sm text-nowrap">
        <b>{{ totalItems() }}</b>
        {{ totalItemsLabel() }} |
        <b>{{ _lastPageNumber() }}</b>
        {{ pagesLabel() }}
      </div>

      <nav hlmPagination>
        <ul hlmPaginationContent>
          @if (showEdges() && !_isFirstPageActive()) {
            <li hlmPaginationItem>
              <hlm-pagination-previous
                [aria-label]="previousAriaLabel()"
                [text]="previousLabel()"
                (click)="goToPrevious()"
              />
            </li>
          }

          @for (page of _pages(); track page) {
            <li hlmPaginationItem>
              @if (page === '...') {
                <hlm-pagination-ellipsis />
              } @else {
                <button
                  type="button"
                  hlmPaginationLink
                  [isActive]="currentPage() === page"
                  (click)="currentPage.set(page)"
                >
                  {{ page }}
                </button>
              }
            </li>
          }

          @if (showEdges() && !_isLastPageActive()) {
            <li hlmPaginationItem>
              <hlm-pagination-next
                [aria-label]="nextAriaLabel()"
                [text]="nextLabel()"
                (click)="goToNext()"
              />
            </li>
          }
        </ul>
      </nav>

      <!-- Show Page Size selector -->
      <label class="sr-only" [for]="_pageSizeTriggerId">{{ pageSizeAriaLabel() }}</label>
      <hlm-select [(value)]="itemsPerPage" class="ml-auto">
        <hlm-select-trigger class="w-fit" [buttonId]="_pageSizeTriggerId">
          <hlm-select-value />
        </hlm-select-trigger>
        <hlm-select-content *hlmSelectPortal>
          <hlm-select-group>
            @for (pageSize of _pageSizesWithCurrent(); track pageSize) {
              <hlm-select-item [value]="pageSize">{{ pageSize }}</hlm-select-item>
            }
          </hlm-select-group>
        </hlm-select-content>
      </hlm-select>
    </div>
  `,
})
export class HlmNumberedPagination {
  private readonly _config = injectHlmPaginationConfig();

  /**
   * The current (active) page.
   */
  public readonly currentPage = model.required<number>();

  /**
   * The number of items per paginated page.
   */
  public readonly itemsPerPage = model.required<number>();

  /**
   * The total number of items in the collection. Only useful when
   * doing server-side paging, where the collection size is limited
   * to a single page returned by the server API.
   */
  public readonly totalItems = input.required<number, NumberInput>({
    transform: numberAttribute,
  });

  /**
   * The number of page links to show.
   */
  public readonly maxSize = input<number, NumberInput>(7, {
    transform: numberAttribute,
  });

  /**
   * Show the first and last page buttons.
   */
  public readonly showEdges = input<boolean, BooleanInput>(true, {
    transform: booleanAttribute,
  });

  /**
   * The page sizes to show.
   * Defaults to [10, 20, 50, 100]
   */
  public readonly pageSizes = input<number[]>([10, 20, 50, 100]);

  /**
   * The label for total items or pages to show
   * Defaults to config's totalItemsLabel
   */
  public readonly totalItemsLabel = input<string>(this._config.totalItemsLabel);

  /**
   * The label for pages to show
   * Defaults to config's pagesLabel
   */
  public readonly pagesLabel = input<string>(this._config.pagesLabel);

  /**
   * The label to show on the next button
   * Defaults to config's nextLabel
   */
  public readonly nextLabel = input<string>(this._config.nextLabel);

  /**
   * The aria-label to show on the next button
   * Defaults to config's nextAriaLabel
   */
  public readonly nextAriaLabel = input<string>(this._config.nextAriaLabel);

  /**
   * The label to show on the previous button
   * Defaults to config's previousLabel
   */
  public readonly previousLabel = input<string>(this._config.previousLabel);

  /**
   * The aria-label to show on the previous button
   * Defaults to config's previousAriaLabel
   */
  public readonly previousAriaLabel = input<string>(this._config.previousAriaLabel);

  /**
   * The accessible label of the page size selector
   * Defaults to config's pageSizeAriaLabel
   */
  public readonly pageSizeAriaLabel = input<string>(this._config.pageSizeAriaLabel);

  protected readonly _pageSizeTriggerId = `hlm-numbered-pagination-page-size-${nextId++}`;

  protected readonly _pageSizesWithCurrent = computed(() => {
    const pageSizes = this.pageSizes();
    return pageSizes.includes(this.itemsPerPage())
      ? pageSizes // if current page size is included, return the same array
      : [...pageSizes, this.itemsPerPage()].sort((a, b) => a - b); // otherwise, add current page size and sort the array
  });

  protected readonly _isFirstPageActive = computed(() => this.currentPage() === 1);
  protected readonly _isLastPageActive = computed(
    () => this.currentPage() === this._lastPageNumber(),
  );

  protected readonly _lastPageNumber = computed(() => {
    if (this.totalItems() < 1) {
      // when there are 0 or fewer (an error case) items, there are no "pages" as such,
      // but it makes sense to consider a single, empty page as the last page.
      return 1;
    }
    return Math.ceil(this.totalItems() / this.itemsPerPage());
  });

  protected readonly _pages = computed(() => {
    const correctedCurrentPage = outOfBoundCorrection(
      this.totalItems(),
      this.itemsPerPage(),
      this.currentPage(),
    );

    if (correctedCurrentPage !== this.currentPage()) {
      // update the current page
      untracked(() => this.currentPage.set(correctedCurrentPage));
    }

    return createPageArray(
      correctedCurrentPage,
      this.itemsPerPage(),
      this.totalItems(),
      this.maxSize(),
    );
  });

  constructor() {
    keepPaginationFocus(this._pages, this.showEdges);
  }

  protected goToPrevious(): void {
    this.currentPage.set(this.currentPage() - 1);
  }

  protected goToNext(): void {
    this.currentPage.set(this.currentPage() + 1);
  }

  protected goToFirst(): void {
    this.currentPage.set(1);
  }

  protected goToLast(): void {
    this.currentPage.set(this._lastPageNumber());
  }
}

type Page = number | '...';

/**
 * Previous / Next are removed on the first / last page, and page buttons can scroll out of the
 * range. When the focused control is removed, move focus to the current page (or the first
 * remaining control) so keyboard users keep their place.
 */
export function keepPaginationFocus(...watched: Signal<unknown>[]): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const renderer = inject(Renderer2);
  let lastFocused: Element | null = null;

  const unlistenIn = renderer.listen(host, 'focusin', (event: FocusEvent) => {
    lastFocused = event.target as Element | null;
  });
  // Forget the control once focus moves to an element outside this pagination (e.g. another
  // pagination on the page). Removing the focused control moves focus to the body without a
  // focusin, so that case still restores focus after the render.
  const unlistenOut = renderer.listen('document', 'focusin', (event: FocusEvent) => {
    // the composed path is not retargeted, so it also works when the pagination is in a shadow root
    if (!event.composedPath().includes(host)) lastFocused = null;
  });
  inject(DestroyRef).onDestroy(() => {
    unlistenIn();
    unlistenOut();
  });

  afterRenderEffect(() => {
    // re-check after any render that can remove a focused control
    watched.forEach((signal) => signal());
    if (!lastFocused || lastFocused.isConnected) return;
    lastFocused = null;

    const doc = host.ownerDocument;
    if (doc.activeElement && doc.activeElement !== doc.body) return;

    const nav = host.querySelector('nav') ?? host;
    const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
    current?.focus();
    if (current && doc.activeElement === current) return;
    nav.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
  });
}

/**
 * Checks that the instance.currentPage property is within bounds for the current page range.
 * If not, return a correct value for currentPage, or the current value if OK.
 *
 * Copied from 'ngx-pagination' package
 */
export function outOfBoundCorrection(
  totalItems: number,
  itemsPerPage: number,
  currentPage: number,
): number {
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  if (totalPages < currentPage && 0 < totalPages) {
    return totalPages;
  }

  if (currentPage < 1) {
    return 1;
  }

  return currentPage;
}

/**
 * Returns an array of Page objects to use in the pagination controls.
 *
 * Copied from 'ngx-pagination' package
 */
export function createPageArray(
  currentPage: number,
  itemsPerPage: number,
  totalItems: number,
  paginationRange: number,
): Page[] {
  // paginationRange could be a string if passed from attribute, so cast to number.
  paginationRange = +paginationRange;
  const pages: Page[] = [];

  // Return 1 as default page number
  // Make sense to show 1 instead of empty when there are no items
  const totalPages = Math.max(Math.ceil(totalItems / itemsPerPage), 1);
  const halfWay = Math.ceil(paginationRange / 2);

  const isStart = currentPage <= halfWay;
  const isEnd = totalPages - halfWay < currentPage;
  const isMiddle = !isStart && !isEnd;

  const ellipsesNeeded = paginationRange < totalPages;
  let i = 1;

  while (i <= totalPages && i <= paginationRange) {
    let label: number | '...';
    const pageNumber = calculatePageNumber(i, currentPage, paginationRange, totalPages);
    const openingEllipsesNeeded = i === 2 && (isMiddle || isEnd);
    const closingEllipsesNeeded = i === paginationRange - 1 && (isMiddle || isStart);
    if (ellipsesNeeded && (openingEllipsesNeeded || closingEllipsesNeeded)) {
      label = '...';
    } else {
      label = pageNumber;
    }
    pages.push(label);
    i++;
  }

  return pages;
}

/**
 * Given the position in the sequence of pagination links [i],
 * figure out what page number corresponds to that position.
 *
 * Copied from 'ngx-pagination' package
 */
function calculatePageNumber(
  i: number,
  currentPage: number,
  paginationRange: number,
  totalPages: number,
) {
  const halfWay = Math.ceil(paginationRange / 2);
  if (i === paginationRange) {
    return totalPages;
  }

  if (i === 1) {
    return i;
  }

  if (paginationRange < totalPages) {
    if (totalPages - halfWay < currentPage) {
      return totalPages - paginationRange + i;
    }
    if (halfWay < currentPage) {
      return currentPage - halfWay + i;
    }
    return i;
  }

  return i;
}
