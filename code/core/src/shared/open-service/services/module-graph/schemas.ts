import * as v from 'valibot';

export const storyIndexPathSchema = v.pipe(
  v.string(),
  v.description('A story-index-style relative path such as `./src/Button.stories.tsx`.')
);

export const storyDependencyDepthSchema = v.pipe(
  v.number(),
  v.description(
    'Breadth-first-search depth: the shortest number of import edges between the source file and this story file.'
  )
);

export const storiesForFilesInputSchema = v.object({
  files: v.pipe(
    v.array(
      v.pipe(
        v.string(),
        v.description(
          'Input source file path. Accepts absolute paths, story-index-style relative paths with `./`, or relative paths without `./`.'
        )
      )
    ),
    v.description('Source files to look up. Output arrays match this input order.')
  ),
});

export const storiesForFilesOutputSchema = v.array(
  v.array(
    v.object({
      storyFile: v.pipe(
        storyIndexPathSchema,
        v.description(
          'Affected story file, returned in the same `./`-prefixed relative import-path format used by the story index.'
        )
      ),
      depth: storyDependencyDepthSchema,
    })
  )
);

/** What the stories toolset reports about a story: its index entry without the rest. */
export type StorySummary = { id: string; title: string; name: string; importPath: string };

// Annotated so the service's declaration carries the named type instead of the expanded schema.
const storySummarySchema: v.GenericSchema<StorySummary> = v.object({
  id: v.string(),
  title: v.string(),
  name: v.string(),
  importPath: v.string(),
});

export const lookupStoriesInputSchema = v.object({
  storyIds: v.optional(v.array(v.string())),
  storyFiles: v.optional(v.array(storyIndexPathSchema)),
});

export const lookupStoriesOutputSchema = v.array(storySummarySchema);

/** A story by id, or by story file and export name, as `stories.preview` takes it. */
export type StorySelector =
  | { storyId: string }
  | { absoluteStoryPath: string; exportName: string; explicitStoryName?: string };

const storySelectorSchema: v.GenericSchema<StorySelector> = v.union([
  v.object({ storyId: v.string() }),
  v.object({
    absoluteStoryPath: v.string(),
    exportName: v.string(),
    explicitStoryName: v.optional(v.string()),
  }),
]);

export type ResolvedStory = StorySummary | { error: string };

export const findStoriesInputSchema = v.object({ stories: v.array(storySelectorSchema) });

export const findStoriesOutputSchema: v.GenericSchema<ResolvedStory[]> = v.array(
  v.union([storySummarySchema, v.object({ error: v.string() })])
);
