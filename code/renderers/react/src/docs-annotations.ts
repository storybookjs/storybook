import type { ProjectAnnotations } from 'storybook/internal/types';

import type { ReactRenderer } from './types.ts';

type DocsAnnotations = Partial<Record<'argTypes' | 'docs', ProjectAnnotations<ReactRenderer>>>;

declare global {
  var __STORYBOOK_REACT_DOCS_ANNOTATIONS__: DocsAnnotations | undefined;
}

// What only Controls and docs need. The preview entries add themselves here when the Storybook UI
// loads them, so a preview made with `definePreview` composes them there and nowhere else. On
// `globalThis`, because a bundler can load an entry and the factory as two copies of this module.
export const docsAnnotations: DocsAnnotations = (globalThis.__STORYBOOK_REACT_DOCS_ANNOTATIONS__ ??=
  {});
