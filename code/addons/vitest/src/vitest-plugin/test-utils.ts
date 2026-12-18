import { inject, type RunnerTask, type TaskMeta, type TestContext } from 'vitest';

import { type Meta, type Story, getStoryChildren, isStory } from 'storybook/internal/csf';
import type { ComponentAnnotations, ComposedStoryFn, Renderer } from 'storybook/internal/types';

import { type Report, composeStory, getCsfFactoryAnnotations } from 'storybook/preview-api';

import {
  STORYBOOK_CORE_GHOST_STORIES_PROVIDE_KEY,
  STORYBOOK_CORE_RENDER_ANALYSIS_PROVIDE_KEY,
  STORYBOOK_TEST_INITIAL_GLOBALS_PROVIDE_KEY,
  STORYBOOK_TEST_PROVIDE_KEY,
} from '../constants.ts';
import { composeInitialGlobals } from './compose-initial-globals.ts';
import { setViewport } from './viewports.ts';

/**
 * Converts a file URL to a file path, handling URL encoding
 *
 * @param url The file URL to convert (e.g. file:///path/to/file.js)
 * @returns The decoded file path
 */
export const convertToFilePath = (url: string): string => {
  // Remove the file:// protocol
  const path = url.replace(/^file:\/\//, '');
  // Handle Windows paths
  const normalizedPath = path.replace(/^\/+([a-zA-Z]:)/, '$1');
  try {
    return decodeURIComponent(normalizedPath);
  } catch {
    return normalizedPath;
  }
};

export const testStory = ({
  exportName,
  story,
  meta,
  skipTags,
  storyId,
  componentPath,
  testName,
  componentName,
}: {
  exportName: string;
  story: ComposedStoryFn | Story<Renderer>;
  meta: ComponentAnnotations | Meta<Renderer>;
  skipTags: string[];
  storyId: string;
  componentPath?: string;
  testName?: string;
  componentName?: string;
}) => {
  return async (context: TestContext & { story: ComposedStoryFn }) => {
    const annotations = getCsfFactoryAnnotations(story, meta);

    const test =
      isStory(story) && testName
        ? getStoryChildren(story).find((child) => child.input.name === testName)
        : undefined;

    const storyAnnotations = test ? test.input : annotations.story;

    let runConfig: Record<string, unknown> = { a11y: true };
    try {
      runConfig = inject(STORYBOOK_TEST_PROVIDE_KEY) ?? { a11y: true };
    } catch {
      // Standalone Vitest runs might not provide Storybook run config.
    }

    let ghostStoriesEnabled = false;
    try {
      ghostStoriesEnabled = inject(STORYBOOK_CORE_GHOST_STORIES_PROVIDE_KEY) ?? false;
    } catch {
      // Standalone Vitest runs might not provide Storybook ghost stories config.
    }

    let renderAnalysisEnabled = false;
    try {
      renderAnalysisEnabled = inject(STORYBOOK_CORE_RENDER_ANALYSIS_PROVIDE_KEY) ?? false;
    } catch {
      // Standalone Vitest runs might not provide Storybook render analysis config.
    }

    // Globals the consumer pinned on this project via `storybookTest({ initialGlobals })`, e.g.
    // `{ theme: 'dark' }` to run the suite under a specific theme. Spread first so Storybook's own
    // run-control globals below always win.
    let userInitialGlobals: Record<string, unknown> = {};
    try {
      userInitialGlobals = inject(STORYBOOK_TEST_INITIAL_GLOBALS_PROVIDE_KEY) ?? {};
    } catch {
      // Standalone Vitest runs might not provide project initial globals.
    }

    const shouldRunA11yTests = !!runConfig.a11y;
    const initialGlobals = composeInitialGlobals({
      userInitialGlobals,
      runConfig,
      ghostStoriesEnabled,
      renderAnalysisEnabled,
      shouldRunA11yTests,
    });

    const composedStory = composeStory(
      storyAnnotations,
      annotations.meta!,
      { initialGlobals },
      annotations.preview ?? globalThis.globalProjectAnnotations,
      exportName
    );

    if (composedStory === undefined || skipTags?.some((tag) => composedStory.tags.includes(tag))) {
      context.skip();
    }

    context.story = composedStory;

    const _task = context.task as RunnerTask & {
      meta: TaskMeta & {
        storyId: string;
        reports: Report[];
        componentPath?: string;
        componentName?: string;
      };
    };

    // The id will always be present, calculated by CsfFile
    // and is needed so that we can add the test to the story in Storybook's UI for the status
    _task.meta.storyId = storyId;
    _task.meta.componentPath = componentPath;
    _task.meta.componentName = componentName;

    await setViewport(composedStory.parameters, composedStory.globals);

    await composedStory.run(undefined);

    _task.meta.reports = composedStory.reporting.reports;

    // Vitest keeps each test's context until its file finishes, so a composed
    // story left on it pins the story's unmounted DOM (through the context
    // store and userEvent targets) for every finished test in the file
    // (#38373). Nothing reads it past this point.
    context.story = undefined;
  };
};
