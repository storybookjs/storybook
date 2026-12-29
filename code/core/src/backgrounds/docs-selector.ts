/**
 * Docs canvases are not always wrapped by `#anchor--${storyId}`.
 *
 * Autodocs wraps each story in an Anchor, so `#anchor--${id} .docs-story` matches.
 * MDX `<Canvas>` renders `.docs-story` outside that anchor: `<Meta>` emits an empty
 * `#anchor--${primaryStoryId}` marker, and other stories have no anchor at all.
 *
 * Keep the autodocs selectors, and also match the canvas that actually contains the
 * story block or iframe for this story.
 */
export const getDocsCanvasSelector = (storyId: string): string =>
  [
    `#anchor--${storyId} .docs-story`,
    `#anchor--primary--${storyId} .docs-story`,
    `.docs-story:has(#story--${storyId})`,
    `.docs-story:has(#story--${storyId}--primary)`,
    `.docs-story:has(#iframe--${storyId})`,
  ].join(', ');
