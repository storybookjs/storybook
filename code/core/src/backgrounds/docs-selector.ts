export const getDocsCanvasSelector = (storyId: string) =>
  [
    `#anchor--${storyId} .docs-story`,
    `#anchor--primary--${storyId} .docs-story`,
    `.docs-story:has(#story--${storyId})`,
    `.docs-story:has(#story--${storyId}--primary)`,
  ].join(', ');
