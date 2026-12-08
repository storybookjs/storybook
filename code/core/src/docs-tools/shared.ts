export const ADDON_ID = 'storybook/docs';
export const PARAM_KEY = `docs`;

/** DOM id of the wrapper element the `Anchor` doc block renders around each story in a docs page. */
export const anchorBlockIdFromId = (storyId: string) => `anchor--${storyId}`;

export const SNIPPET_RENDERED = `${ADDON_ID}/snippet-rendered`;

export enum SourceType {
  /**
   * AUTO is the default
   *
   * Use the CODE logic if:
   *
   * - The user has set a custom source snippet in `docs.source.code` story parameter
   * - Nothing can say how the story is drawn: no snippet of the story-docs service, and none the
   *   renderer makes while the story renders, which it does for a story that takes args
   *
   * Use how the story is drawn otherwise: its JSX, its template or its markup
   */
  AUTO = 'auto',

  /** Render the code extracted by csf-plugin */
  CODE = 'code',

  /** Render how the story is drawn, also where the renderer would not make a snippet of it */
  DYNAMIC = 'dynamic',
}
