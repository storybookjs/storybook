import type React from 'react';

import { PRELOAD_ENTRIES, STORY_FINISHED } from 'storybook/internal/core-events';
import { definePreviewAddon } from 'storybook/internal/csf';
import { addons } from 'storybook/preview-api';

import { preloadDocs } from './DocsRenderer.ts';
import * as addonAnnotations from './preview';
import type { DocsTypes } from './types';

export { DocsRenderer } from './DocsRenderer.ts';
export type { DocsTypes };

// The docs blocks must not compete with the first story, so they load once it has finished and
// the manager preloads what the user may open next. A project that only loads `./preview` does
// not get this background load: it loads the docs blocks at its first docs page.
addons
  .ready()
  .then((channel) =>
    channel.once(STORY_FINISHED, () => channel.once(PRELOAD_ENTRIES, preloadDocs))
  );

declare module 'mdx/types' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    type Element = React.JSX.Element;
    type ElementClass = React.JSX.ElementClass;
    type IntrinsicElements = React.JSX.IntrinsicElements;
  }
}

export default () => definePreviewAddon<DocsTypes>(addonAnnotations);
