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

// Whether the code of `story` cannot be edited in this preview.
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
}): boolean {
  return (
    // The renderer brings nothing that draws a story from typed code.
    !renderFromCode ||
    // The story's file hands out no names for typed code to use.
    !csfFile.moduleScope ||
    // The story's play function mounts the story itself.
    !!story.usesMount ||
    // `docs.source.transform` rewrites the code that is shown.
    typeof story.parameters.docs?.source?.transform === 'function' ||
    // The docs page draws the story in an iframe of its own.
    (onDocsPage && !story.parameters.docs?.story?.inline) ||
    // A window that may speak on this page's channel can write the story docs whose code a reader
    // starts typing from. With `security.insecureIframeMessaging` that is any window.
    globalThis.INSECURE_IFRAME_MESSAGING === true ||
    // The window that frames this page always may. On another origin it is not this Storybook.
    !isFramedByOwnOrigin() ||
    // The page's Content Security Policy forbids running typed code.
    blockedByCsp
  );
}
