import type { StoryCodeReadOnly } from 'storybook/internal/core-events';
import type { CSFFile, PreparedStory, RenderFromCode, Renderer } from 'storybook/internal/types';

// Reading a property of a window on another origin throws.
const isManagerOnOwnOrigin = () => {
  try {
    return globalThis.parent.location.origin === globalThis.location.origin;
  } catch {
    return false;
  }
};

// Whether a channel event was posted by a window on this page's own origin: only the postMessage
// transport writes a `source`. A page on an opaque origin, which reads "null", has none to match.
export function isFromOwnOrigin(event: { source?: unknown }) {
  const { origin } = globalThis;
  return !!origin && origin !== 'null' && event.source === origin;
}

// Why the code of `story` cannot be edited in this preview, or `undefined` when it can.
export function storyCodeReadOnly<TRenderer extends Renderer>({
  story,
  csfFile,
  renderFromCode,
  onDocsPage,
  blockedByCsp,
}: {
  story: PreparedStory<TRenderer>;
  csfFile: CSFFile<TRenderer>;
  renderFromCode: RenderFromCode<TRenderer> | undefined;
  onDocsPage: boolean;
  blockedByCsp: boolean;
}): StoryCodeReadOnly | undefined {
  if (!renderFromCode) {
    return 'renderer';
  }
  if (!csfFile.moduleScope) {
    return 'module-scope';
  }
  if (story.usesMount) {
    return 'mount';
  }
  if (typeof story.parameters.docs?.source?.transform === 'function') {
    return 'source-transform';
  }
  // The editor of a docs page is in the preview itself; the editor of a story page is in the manager.
  if (onDocsPage ? !story.parameters.docs?.story?.inline : !isManagerOnOwnOrigin()) {
    return onDocsPage ? 'iframe' : 'origin';
  }
  return blockedByCsp ? 'csp' : undefined;
}
