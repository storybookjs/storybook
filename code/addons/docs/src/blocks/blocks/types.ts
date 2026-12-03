import type { ModuleExport } from 'storybook/internal/types';

export const PRIMARY_STORY = '^';

// TODO

export type Component = any;

export type DocsStoryProps = {
  of: ModuleExport;
  expanded?: boolean;
  withToolbar?: boolean;
  /**
   * Whether the story is forced to always display its initial args, making it non-interactive in
   * autodocs. Set to `false` if the story uses `useArgs` to manage state (controlled components),
   * to make it interactive in autodocs.
   */
  forceInitialArgs?: boolean;
  /**
   * @deprecated Use `forceInitialArgs` instead.
   */
  __forceInitialArgs?: boolean;
  __primary?: boolean;
};
