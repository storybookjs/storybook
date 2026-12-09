/**
 * Names a story, for the preview's story-code methods and as the payload of `STORY_CODE_UPDATED`.
 * That event says only to read the story's code again: typed code stays in the preview, which says
 * it where it is asked directly (`preview.storyCode()`).
 */
export interface StoryCodePayload {
  storyId: string;
}

/** What a preview says of code typed for a story that does not compile. */
export const STORY_CODE_DOES_NOT_COMPILE = 'This does not compile.';

/** What a preview says of the code of one of its stories. */
export interface StoryCodeState {
  storyId: string;
  /**
   * The code last typed for the story, as its renderer reads it: for React, JSX or a render
   * function. Absent when the story is drawn as its file has it.
   */
  code?: string;
  /** Why `code` does not draw the story, which is then drawn as it last was. */
  error?: { message: string };
  /** The story's code cannot be edited. Absent when it can. */
  readOnly?: true;
  /**
   * Typed code is drawn with the story's args by the story's own render, which markup it returns
   * cannot say as a render function does: see `CodeDialect.drawnByRender`.
   */
  drawnWithArgs?: true;
}
