import type { RenderFromCode } from 'storybook/internal/types';

import type { ReactRenderer } from './types.ts';

// An annotation of its own, so that React's portable stories, which never draw typed code, leave it
// out. Next.js bundles those, and would otherwise carry a copy of Sucrase.
export const renderFromCode: RenderFromCode<ReactRenderer> = async (code, options) =>
  (await import('./renderFromCode.tsx')).renderFromCode(code, options);
