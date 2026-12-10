/**
 * Names a story, for the preview's story-code methods and as the payload of `STORY_CODE_UPDATED`.
 * That event says only to read the story's code again: typed code stays in the preview, which says
 * it where it is asked directly (`preview.storyCode()`).
 */
export interface StoryCodePayload {
  storyId: string;
}

/**
 * Why typed code does not draw its story: it does not compile, on `line` of the code where its
 * renderer knows which, counted from 1, or drawing it threw `message`. The editor says it in words.
 */
export type StoryCodeError = { compiles: false; line?: number } | { message: string };

/** What a preview says of the code of one of its stories. */
export interface StoryCodeState {
  storyId: string;
  /**
   * The code last typed for the story, as its renderer reads it: for React, JSX or a render
   * function. Absent when the story is drawn as its file has it.
   */
  code?: string;
  /** Why `code` does not draw the story, which is then drawn as it last was. */
  error?: StoryCodeError;
  /** The story's code cannot be edited. Absent when it can. */
  readOnly?: true;
  /**
   * The story has a render of its own, not the project's, which draws typed markup with the args
   * it takes where the dialect says so: see `CodeDialect.drawnByRender`.
   */
  ownRender?: true;
}
