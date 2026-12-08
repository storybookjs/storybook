import type { StoryCodeReadOnly } from 'storybook/internal/core-events';
import type { CSFFile, PreparedStory, RenderFromCode, Renderer } from 'storybook/internal/types';

// Whether the window that frames this page, if any, is on this page's origin. Reading a property
// of a window on another origin throws.
const isFramedByOwnOrigin = () => {
  try {
    return globalThis.parent.location.origin === globalThis.location.origin;
  } catch {
    return false;
  }
};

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
  if (onDocsPage && !story.parameters.docs?.story?.inline) {
    return 'iframe';
  }
  // The window that frames this page speaks on its channel, so it can write the story docs whose
  // code a reader starts typing from. On another origin it is not this Storybook.
  if (!isFramedByOwnOrigin()) {
    return 'origin';
  }
  return blockedByCsp ? 'csp' : undefined;
}
