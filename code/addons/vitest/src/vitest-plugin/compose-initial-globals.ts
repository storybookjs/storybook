import { STORYBOOK_TEST_PROVIDE_KEY } from '../constants.ts';
import type { RunConfig } from '../types.ts';

/**
 * Build the globals each story runs under: the project's `initialGlobals` (set via
 * `storybookTest({ initialGlobals })`), then the globals the caller asked this story to run under
 * (`globalsByStoryId`, keyed by the same story id the Node side resolved the selector to — for a
 * `.test()` child, the child's own id), both merged BENEATH Storybook's own run-control globals,
 * so those always win and a consumer can't clobber them (`a11y.manual`, the test-provided run
 * config, and the ghost-stories / render-analysis flags).
 */
export const composeInitialGlobals = ({
  userInitialGlobals,
  runConfig,
  storyId,
  ghostStoriesEnabled,
  renderAnalysisEnabled,
  shouldRunA11yTests,
}: {
  userInitialGlobals: Record<string, unknown>;
  runConfig: RunConfig;
  storyId?: string;
  ghostStoriesEnabled: boolean;
  renderAnalysisEnabled: boolean;
  shouldRunA11yTests: boolean;
}): Record<string, unknown> => {
  // Start from the project's globals, layer this story's requested globals over them, then force
  // Storybook's run-control globals on top so neither can override them (whatever value they set
  // for these keys).
  const requestedGlobals =
    storyId === undefined ? undefined : runConfig.globalsByStoryId?.[storyId];
  const globals: Record<string, unknown> = { ...userInitialGlobals, ...requestedGlobals };

  // The per-story map is run-wide bookkeeping: a story only needs its own entry, already merged
  // above, so it does not ride along in every story's test-provided config.
  const { globalsByStoryId: _globalsByStoryId, ...testProvidedConfig } = runConfig;
  globals[STORYBOOK_TEST_PROVIDE_KEY] = testProvidedConfig;

  // Match the original behaviour: the key is present only when the feature is enabled, so a
  // project-supplied value is dropped when it isn't.
  if (ghostStoriesEnabled) {
    globals.ghostStories = { enabled: true };
  } else {
    delete globals.ghostStories;
  }
  if (renderAnalysisEnabled) {
    globals.renderAnalysis = { enabled: true };
  } else {
    delete globals.renderAnalysis;
  }

  // Keep any other a11y globals the project set; only `manual` is owned by the run.
  globals.a11y = {
    ...(globals.a11y as Record<string, unknown> | undefined),
    manual: !shouldRunA11yTests,
  };

  return globals;
};
