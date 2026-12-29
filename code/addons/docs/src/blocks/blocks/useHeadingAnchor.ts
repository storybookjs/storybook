import type { ReactNode } from 'react';
import { useContext, useMemo } from 'react';

import GithubSlugger from 'github-slugger';

import { DocsSluggerContext } from './DocsSluggerContext.ts';

// Preserve the legacy singleton when a heading is rendered outside a Docs tree.
export const slugs = new GithubSlugger();

export const useHeadingAnchor = (children: ReactNode, disableAnchor?: boolean) => {
  const slugger = useContext(DocsSluggerContext) ?? slugs;
  const text = typeof children === 'string' ? children : undefined;
  // The slugger numbers repeated text, so slugging on every render would change the anchor.
  return useMemo(
    () => (disableAnchor || text === undefined ? undefined : slugger.slug(text.toLowerCase())),
    [disableAnchor, slugger, text]
  );
};
