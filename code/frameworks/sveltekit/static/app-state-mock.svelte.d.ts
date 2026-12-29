// Types of `app-state-mock.svelte.js`, which ships as JavaScript because Svelte compiles its runes
// in the user's project
import type { Mock } from 'storybook/test';

interface NavigationTarget {
  params: Record<string, string> | null;
  route: { id: string | null };
  url: URL;
}

export interface Page {
  url: URL;
  params: Record<string, string>;
  route: { id: string | null };
  status: number;
  error: { message: string } | null;
  data: Record<string, any>;
  state: Record<string, any>;
  form: any;
}

export interface Navigating {
  from: NavigationTarget | null;
  to: NavigationTarget | null;
  type: 'form' | 'leave' | 'link' | 'goto' | 'popstate' | null;
  willUnload: boolean | null;
  delta: number | null;
  complete: Promise<void> | null;
}

export declare let page: Page;
export declare let navigating: Navigating;
export declare let updated: { current: boolean; check: Mock<() => Promise<boolean>> };

/** Resets `page`, `navigating` and `updated` to their defaults. The framework calls it before every story. */
export declare function resetAppState(): void;

export interface PageDefaultsCopy {
  /** The default values of the reset that the copy is from */
  defaults: Page;
  /** The copies of them */
  values: Page;
}

/** Copies the default values of `page` as they are now, for `pageDefaultsChanged` to compare with. */
export declare function copyPageDefaults(): PageDefaultsCopy;

/**
 * Tells if a write went into a default value of `page` since `copy`. Without a copy, or with one
 * from before the last reset, it tells if one did since that reset. The setters of `page` don't see
 * such a write.
 */
export declare function pageDefaultsChanged(copy?: PageDefaultsCopy): boolean;
