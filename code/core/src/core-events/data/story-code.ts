/**
 * Why a story's code cannot be edited where it is asked.
 *
 * - `renderer`: the renderer brings nothing that draws a story from typed code.
 * - `module-scope`: the story's file hands out no names for typed code to use.
 * - `mount`: the story's play function mounts the story itself.
 * - `source-transform`: `docs.source.transform` rewrites the code that is shown.
 * - `iframe`: the docs page draws the story in an iframe of its own.
 * - `origin`: the manager is on another origin than the preview.
 * - `csp`: the page's Content Security Policy forbids running typed code.
 */
export type StoryCodeReadOnly =
  | 'renderer'
  | 'module-scope'
  | 'mount'
  | 'source-transform'
  | 'iframe'
  | 'origin'
  | 'csp';

export interface UpdateStoryCodePayload {
  storyId: string;
  /** What is typed for the story, as its renderer reads it: for React, JSX or a render function. */
  code: string;
}

/** The payload of `REQUEST_STORY_CODE` and of `RESET_STORY_CODE`. */
export interface StoryCodePayload {
  storyId: string;
}

export interface StoryCodeUpdatedPayload {
  storyId: string;
  /** The code last typed for the story. Absent when the story is drawn as its file has it. */
  code?: string;
  /** Why `code` does not draw the story, which is then drawn as it last was. */
  error?: { message: string };
  /** Why the story's code cannot be edited. Absent when it can. */
  readOnly?: StoryCodeReadOnly;
}
