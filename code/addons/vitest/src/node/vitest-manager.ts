import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { CoverageOptions, TestProject, TestSpecification, Vitest } from 'vitest/node';

import { getProjectRoot, resolvePathInStorybookCache } from 'storybook/internal/common';
import { Tag } from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import type { StoryId, StoryIndexEntry } from 'storybook/internal/types';

import * as find from 'empathic/find';
import * as walk from 'empathic/walk';
import { limitAsync } from 'es-toolkit/promise';
import { escapeRegExp } from 'es-toolkit/string';
import path, { dirname, join, normalize, resolve } from 'pathe';
// eslint-disable-next-line depend/ban-dependencies
import slash from 'slash';

import {
  COVERAGE_DIRECTORY,
  STORYBOOK_TEST_PROVIDE_KEY,
  getVitestProjectName,
} from '../constants.ts';
import { log } from '../logger.ts';
import type { TriggerRunEvent } from '../types.ts';
import type { StorybookCoverageReporterOptions } from './coverage-reporter.ts';
import { StorybookReporter } from './reporter.ts';
import { isAffectedByChange } from './is-affected-by-change.ts';
import type { TestManager } from './test-manager.ts';

const VITEST_CONFIG_FILE_EXTENSIONS = ['mts', 'mjs', 'cts', 'cjs', 'ts', 'tsx', 'js', 'jsx'];
// We have to tell Vitest that it runs as part of Storybook
process.env.VITEST_STORYBOOK = 'true';

/**
 * The Storybook vitest plugin adds double space characters so that it's possible to do a regex for
 * all test run use cases. Otherwise, if there were two unrelated stories like "Primary Button" and
 * "Primary Button Mobile", once you run tests for "Primary Button" and its children it would also
 * match "Primary Button Mobile". As it turns out, this limitation is also present in the Vitest
 * VSCode extension and the issue would occur with normal vitest tests as well, but because we use
 * double spaces, we circumvent the issue.
 */
export const DOUBLE_SPACES = '  ';

/**
 * Turns a story index `importPath` into the absolute module ID Vitest uses for the test file. Test
 * files are registered and test specifications are matched to stories by this exact key.
 */
export const toModuleId = (importPath: string) => path.join(process.cwd(), importPath);
const getTestName = (name: string) => `${name}${DOUBLE_SPACES}`;

export class VitestManager {
  vitest: Vitest | null = null;

  private testNameSeparator = ' ';

  private cleanOnRerun = true;

  vitestStartupCounter = 0;

  // Starting a run wipes the coverage directory, so a run waits for the previous one to end.
  private readonly withRunSetup = limitAsync((setup: () => Promise<void>) => setup(), 1);

  // Vitest may still be starting when cancelCurrentRun returns.
  private runningPromise: Promise<unknown> | null = null;

  // Tracked here because `vitest.config.coverage.enabled` does not follow `disableCoverage()`.
  coverageEnabled = false;

  constructor(private testManager: TestManager) {}

  async startVitest({ coverage }: { coverage: boolean }) {
    const { createVitest, version } = await import('vitest/node');
    const isVitest5 = Number.parseInt(version, 10) >= 5;
    this.testNameSeparator = isVitest5 ? ' > ' : ' ';
    // With cleanOnRerun, Vitest also cleans up after each run. Vitest 5 only releases its coverage
    // directory lock there, but Vitest 4 can delete files that a browser page is still writing.
    this.cleanOnRerun = isVitest5;

    const storybookCoverageReporter: [string, StorybookCoverageReporterOptions] = [
      // Vitest resolves a package name from its own files, which may not see this addon.
      fileURLToPath(import.meta.resolve('@storybook/addon-vitest/internal/coverage-reporter')),
      {
        // A function, not the manager itself: Vitest deep-clones coverage options when coverage
        // is toggled at runtime, and the reporter must reach the live manager.
        getTestManager: () => this.testManager,
      },
    ];
    // Always pass the full options so `enableCoverage()` can turn coverage on later.
    const coverageOptions = {
      enabled: coverage,
      clean: true,
      cleanOnRerun: this.cleanOnRerun,
      reportOnFailure: true,
      reporter: [['html', {}], storybookCoverageReporter],
      reportsDirectory: resolvePathInStorybookCache(COVERAGE_DIRECTORY),
    } as CoverageOptions;

    // In monorepos, the Storybook configDir (e.g. packages/web-app/.storybook) identifies
    // the sub-package. We start the Vitest config search from its parent (the package root)
    // and traverse upward to the project root, so configs in both sub-packages and the
    // monorepo root are found. Without this, find.any defaults to process.cwd() which may
    // be the monorepo root and would miss sub-package configs entirely.
    const configDir = this.testManager.storybookOptions.configDir;
    const packageRoot = configDir ? dirname(resolve(configDir)) : undefined;

    const configFiles = [
      ...VITEST_CONFIG_FILE_EXTENSIONS.flatMap((ext) => [
        `vitest.config.${ext}`,
        `vite.config.${ext}`,
      ]),
    ];

    const potentialConfigFileLocations = walk.up(packageRoot || process.cwd(), {
      last: getProjectRoot(),
    });

    let vitestConfigLocation: string | undefined;
    let firstVitestConfig: string | undefined;

    for (const location of potentialConfigFileLocations) {
      for (const file of configFiles) {
        const maybe = find.any([file], {
          cwd: location,
          last: getProjectRoot(),
        });
        if (maybe && existsSync(maybe)) {
          firstVitestConfig ??= dirname(maybe);
          const content = readFileSync(maybe, 'utf8');
          if (content.includes('storybookTest') || content.includes('@storybook/addon-vitest')) {
            vitestConfigLocation = dirname(maybe);
            break;
          }
        }
      }
      if (vitestConfigLocation) {
        break;
      }
    }

    const storybookConfigDir = normalize(process.env.STORYBOOK_CONFIG_DIR ?? '');

    const vitestConfigFallbackLocation = firstVitestConfig || packageRoot || process.cwd();

    try {
      this.vitest = await createVitest('test', {
        root: vitestConfigLocation ?? vitestConfigFallbackLocation,
        configLoader: this.testManager.configLoader,
        watch: true,
        passWithNoTests: false,
        project: [
          getVitestProjectName(storybookConfigDir),
          getVitestProjectName(storybookConfigDir, '*'),
        ],
        // TODO:
        // Do we want to enable Vite's default reporter?
        // The output in the terminal might be too spamy and it might be better to
        // find a way to just show errors and warnings for example
        // Otherwise it might be hard for the user to discover Storybook related logs
        reporters: ['default', new StorybookReporter(this.testManager)],
        coverage: coverageOptions,
      });
      this.coverageEnabled = coverage;
    } catch (err: any) {
      const originalMessage = String(err.message);
      if (originalMessage.includes('Found multiple projects')) {
        const custom = [
          'Storybook was unable to start the test run because you have multiple Vitest projects (or browsers) in headed mode.',
          'Please set `headless: true` in your Storybook vitest config.\n\n',
        ].join('\n');

        if (!originalMessage.startsWith(custom)) {
          err.message = `${custom}${originalMessage}`;
        }
      }

      throw err;
    }

    if (this.vitest) {
      this.vitest.onCancel(() => {
        // TODO: handle cancellation
      });
    }

    try {
      if (typeof this.vitest.standalone === 'function') {
        await this.vitest.standalone();
      } else {
        await this.vitest.init();
      }
    } catch (e: any) {
      let message = 'Failed to initialize Vitest';
      const isV8 = e.message?.includes('@vitest/coverage-v8');
      const isIstanbul = e.message?.includes('@vitest/coverage-istanbul');

      if (
        (e.message?.includes('Failed to load url') && (isIstanbul || isV8)) ||
        // Vitest will sometimes not throw the correct missing-package-detection error, so we have to check for this as well
        (e instanceof TypeError &&
          e?.message === "Cannot read properties of undefined (reading 'name')")
      ) {
        const coveragePackage = isIstanbul ? 'coverage-istanbul' : 'coverage-v8';
        message += `\n\nPlease install the @vitest/${coveragePackage} package to collect coverage\n`;
      }
      this.testManager.reportFatalError(message, e);
      return;
    }

    await this.setupWatchers();
  }

  async restartVitest() {
    return this.testManager.withActivity(() =>
      this.withRunSetup(async () => {
        await this.runningPromise?.catch(() => {});
        await this.vitest?.close();
        // Drop the closed instance before restarting. The coverage reporter options passed to
        // createVitest reference this manager, and Vitest deep-clones its options — on Vite 6
        // that traversal reaches the closed module runner's `import.meta.env` proxy (an own
        // property of ModuleRunner there), whose get trap throws on any dynamic access.
        this.vitest = null;
        // The next full run turns coverage on. Starting with it would take Vitest 5's coverage
        // directory lock, which only a full run releases.
        await this.startVitest({ coverage: false });
      })
    );
  }

  async close() {
    await this.withRunSetup(async () => {
      await this.cancelCurrentRun().catch(() => {});
      await this.vitest?.close();
    });
  }

  private async setCoverage(enabled: boolean) {
    if (!this.vitest || this.coverageEnabled === enabled) {
      return;
    }
    if (enabled) {
      await this.vitest.enableCoverage();
    } else {
      this.vitest.disableCoverage();
    }
    this.coverageEnabled = enabled;
  }

  private resetGlobalTestNamePattern() {
    this.vitest?.setGlobalTestNamePattern('');
  }

  private updateLastChanged(filepath: string) {
    this.vitest!.projects.forEach(({ browser, vite }) => {
      if (vite) {
        const serverMods = vite.moduleGraph.getModulesByFile(filepath);
        serverMods?.forEach((mod) => vite.moduleGraph.invalidateModule(mod));
      }
      if (browser) {
        const browserMods = browser.vite.moduleGraph.getModulesByFile(filepath);
        browserMods?.forEach((mod) => browser.vite.moduleGraph.invalidateModule(mod));
      }
    });
  }

  private getStories(requestStoryIds?: string[]): StoryIndexEntry[] {
    const index = this.testManager.storyIndex;
    if (requestStoryIds) {
      const stories: StoryIndexEntry[] = [];
      for (const id of requestStoryIds) {
        const entry = index.entries[id];
        if (entry?.type === 'story') {
          stories.push(entry);
        }
      }
      return stories;
    }
    return Object.values(index.entries).filter((entry) => entry.type === 'story');
  }

  /**
   * Builds the exact Vitest name-pattern fragment for one selected Storybook entry.
   *
   * The pattern differs by entry type:
   *
   * - Component entry (has child stories/tests): match the whole describe block prefix
   * - Story-test entry (has parent): match "parent describe + test name" exactly
   * - Regular story entry: match the story name exactly
   */
  private buildStoryTestNamePattern(
    story: StoryIndexEntry,
    allStories: StoryIndexEntry[],
    storiesById: Record<StoryId, StoryIndexEntry>
  ) {
    const isParentStory = allStories.some((candidate) => story.id === candidate.parent);

    if (isParentStory) {
      return `^${escapeRegExp(getTestName(story.name))}`;
    }

    if (story.parent) {
      const parentStory = storiesById[story.parent];
      if (!parentStory) {
        throw new Error(`Parent story not found for story ${story.id}`);
      }

      return `^${escapeRegExp(getTestName(parentStory.name))}${this.testNameSeparator}${escapeRegExp(story.name)}$`;
    }

    return `^${escapeRegExp(story.name)}$`;
  }

  /**
   * Combines multiple per-story patterns into one global regex so Vitest can run an exact subset of
   * tests across one or more files in a single invocation.
   */
  private buildTestNamePatternForStories(
    selectedStories: StoryIndexEntry[],
    allStories: StoryIndexEntry[]
  ) {
    const storiesById = Object.fromEntries(allStories.map((story) => [story.id, story])) as Record<
      StoryId,
      StoryIndexEntry
    >;

    const storyPatterns = [
      ...new Set(
        selectedStories.map((story) =>
          this.buildStoryTestNamePattern(story, allStories, storiesById)
        )
      ),
    ];

    if (!storyPatterns.length) {
      return undefined;
    }

    if (storyPatterns.length === 1) {
      return new RegExp(storyPatterns[0]);
    }

    // Build one "OR" expression across all selected stories.
    // Example when storyPatterns are "^One$" and "^Parent  Child$":
    //   /(?:(?:^One$)|(?:^Parent  Child$))/
    //
    // Why wrap each pattern with (?:...)?
    // - Keeps each full, already-anchored pattern isolated as one alternative.
    // - Prevents precedence issues when joining with `|`.
    // - Uses non-capturing groups to avoid unnecessary capture groups.
    return new RegExp(`(?:${storyPatterns.map((pattern) => `(?:${pattern})`).join('|')})`);
  }

  private filterTestSpecifications(
    testSpecifications: TestSpecification[],
    stories: StoryIndexEntry[]
  ) {
    const filteredTestSpecifications: TestSpecification[] = [];
    const filteredStoryIds: StoryId[] = [];

    const storiesByImportPath: Record<StoryIndexEntry['importPath'], StoryIndexEntry[]> = {};

    for (const story of stories) {
      const absoluteImportPath = toModuleId(story.importPath);
      if (!storiesByImportPath[absoluteImportPath]) {
        storiesByImportPath[absoluteImportPath] = [];
      }
      storiesByImportPath[absoluteImportPath].push(story);
    }

    for (const testSpecification of testSpecifications) {
      const { env = {} } = testSpecification.project.config;
      const include = env.__VITEST_INCLUDE_TAGS__?.split(',').filter(Boolean) ?? [Tag.TEST];
      const exclude = env.__VITEST_EXCLUDE_TAGS__?.split(',').filter(Boolean) ?? [];
      const skip = env.__VITEST_SKIP_TAGS__?.split(',').filter(Boolean) ?? [];

      const storiesInTestSpecification = storiesByImportPath[testSpecification.moduleId] ?? [];

      const filteredStories = storiesInTestSpecification.filter((story) => {
        if (include.length && !include.some((tag) => story.tags?.includes(tag))) {
          return false;
        }
        if (exclude.some((tag) => story.tags?.includes(tag))) {
          return false;
        }
        // Skipped tests are intentionally included here
        return true;
      });

      if (!filteredStories.length) {
        continue;
      }

      if (!this.testManager.store.getState().watching) {
        // Clear the file cache if watch mode is disabled
        this.updateLastChanged(testSpecification.moduleId);
      }

      filteredTestSpecifications.push(testSpecification);
      filteredStoryIds.push(
        ...filteredStories
          // Don't count skipped stories, because StorybookReporter doesn't include them either
          .filter((story) => !skip.some((tag) => story.tags?.includes(tag)))
          .map((story) => story.id)
      );
    }

    return { filteredTestSpecifications, filteredStoryIds };
  }

  private async runSpecifications(
    prepare: () => Promise<TestSpecification[]>,
    state: Omit<Parameters<TestManager['runTestsWithState']>[0], 'callback'>
  ) {
    let run: Promise<void> | undefined;
    await this.withRunSetup(async () => {
      await this.stopPreviousRun();
      this.resetGlobalTestNamePattern();
      // Release the setup queue once Vitest starts so the next run can cancel this one.
      const started = Promise.withResolvers<void>();
      run = this.testManager.runTestsWithState({
        ...state,
        callback: async () => {
          try {
            const specs = await prepare();
            const { config } = this.testManager.store.getState().currentRun;
            this.vitest!.provide(STORYBOOK_TEST_PROVIDE_KEY, config);
            const tests = this.vitest!.runTestSpecifications(specs, state.triggeredBy !== 'watch');
            started.resolve();
            await tests;
          } catch (err) {
            if (state.triggeredBy !== 'watch') {
              this.testManager.reportFatalError('Failed to run tests', err);
            }
            throw err;
          } finally {
            this.resetGlobalTestNamePattern();
          }
        },
      });
      this.runningPromise = run;
      await Promise.race([started.promise, run]);
    });
    await run;
  }

  async runTests(runPayload: TriggerRunEvent['payload']) {
    await this.runSpecifications(() => this.prepareRun(runPayload), {
      storyIds: runPayload.fileFilters || runPayload.storyFiles ? [] : runPayload.storyIds,
      triggeredBy: runPayload.triggeredBy,
      configOverride: runPayload.configOverride,
    });
  }

  private async prepareRun(runPayload: TriggerRunEvent['payload']) {
    const { watching, currentRun } = this.testManager.store.getState();
    const coverageShouldBeEnabled =
      !!currentRun.config.coverage &&
      !watching &&
      !runPayload.fileFilters &&
      !runPayload.storyFiles &&
      (runPayload?.storyIds?.length ?? 0) === 0;

    if (!this.vitest) {
      await this.startVitest({ coverage: coverageShouldBeEnabled });
    } else {
      await this.setCoverage(coverageShouldBeEnabled);
    }

    if (coverageShouldBeEnabled && !this.cleanOnRerun) {
      const provider = await this.vitest!.createCoverageProvider();
      await provider?.clean();
    }

    const allStories = this.getStories();
    const matchedSpecifications = await this.getStorybookTestSpecifications(runPayload.fileFilters);
    const storyFiles = runPayload.storyFiles && new Set(runPayload.storyFiles.map(toModuleId));
    const testSpecifications = storyFiles
      ? matchedSpecifications.filter(({ moduleId }) => storyFiles.has(moduleId))
      : matchedSpecifications;
    const matchedFiles =
      (runPayload.fileFilters || storyFiles) &&
      new Set(testSpecifications.map(({ moduleId }) => moduleId));

    const filteredStories = allStories.filter(
      (story) =>
        (!runPayload.storyIds || runPayload.storyIds.includes(story.id)) &&
        (!matchedFiles || matchedFiles.has(toModuleId(story.importPath)))
    );

    if (runPayload.storyIds?.length) {
      const regex = this.buildTestNamePatternForStories(filteredStories, allStories);
      if (regex) {
        this.vitest!.setGlobalTestNamePattern(regex);
      }
    }

    const { filteredTestSpecifications, filteredStoryIds } = this.filterTestSpecifications(
      testSpecifications,
      filteredStories
    );

    if (matchedFiles) {
      this.testManager.setRunStories(
        filteredStories.map((story) => story.id),
        runPayload.fileFilters &&
          new Set(matchedSpecifications.map(({ moduleId }) => moduleId)).size
      );
    }
    this.testManager.store.setState((s) => ({
      ...s,
      currentRun: {
        ...s.currentRun,
        totalTestCount: filteredStoryIds.length,
      },
    }));

    return filteredTestSpecifications;
  }

  async cancelCurrentRun() {
    await this.vitest?.cancelCurrentRun('keyboard-input');
    await this.runningPromise;
  }

  /**
   * Must be awaited before the state of a new run is set up. Vitest keeps reporting the tests that
   * were already running until the cancelled run is over, and results don't say which run they
   * belong to. Errors are ignored because the previous run reports its own.
   */
  async stopPreviousRun() {
    try {
      await this.cancelCurrentRun();
    } catch {
      // A failed cancel can return while the run is still going.
      await this.vitest?.waitForTestRunEnd().catch(() => {});
      await this.runningPromise?.catch(() => {});
    }
  }

  /**
   * Makes sure every Storybook project knows about the given test files.
   *
   * Vitest caches its list of test files after the first glob and only adds new files when its
   * Vite watcher reports them. Story files created outside the Vite root after startup never reach
   * that watcher, even though Storybook has already indexed them, so they'd be silently dropped
   * from every run. `matchesTestGlob` both checks a file against a project's include/exclude globs
   * and adds it to that project's cached list (it returns early for files the project already
   * has), so this mirrors what Vitest itself does on file creation.
   */
  registerTestFiles(moduleIds: Iterable<string>) {
    if (!this.vitest) {
      // Vitest globs all test files when it starts, nothing to register yet
      return;
    }
    const storybookProjects = this.vitest.projects.filter((p) => this.isStorybookProject(p));
    for (const moduleId of moduleIds) {
      for (const project of storybookProjects) {
        try {
          project.matchesTestGlob(moduleId);
        } catch (e) {
          // e.g. a stale index entry for a file that was just deleted, with includeSource enabled
          logger.debug(`Could not check ${moduleId} against the Vitest test globs: ${e}`);
        }
      }
    }
  }

  // With file filters: the story files they match, as `vitest Button` finds its test files
  async getStorybookTestSpecifications(fileFilters?: string[]) {
    const globTestSpecifications = (await this.vitest?.globTestSpecifications(fileFilters)) ?? [];
    return (
      globTestSpecifications.filter((workspaceSpec) =>
        this.isStorybookProject(workspaceSpec.project)
      ) ?? []
    );
  }

  async runAffectedTestsAfterChange(changedFilePath: string, event: 'change' | 'add') {
    const id = slash(changedFilePath);
    this.vitest?.logger.clearHighlightCache(id);
    this.updateLastChanged(id);

    if (event === 'add') {
      this.registerTestFiles([id]);
    }

    // when watch mode is disabled, don't trigger any tests (below)
    // but still invalidate the cache for the changed file, which is handled above
    if (!this.testManager.store.getState().watching) {
      return;
    }
    if (!this.vitest) {
      return;
    }

    await this.testManager.withActivity(async () => {
      const storybookProject = this.vitest!.projects.find((p) => this.isStorybookProject(p));
      // we create synthetic TestSpecifications for the preview annotations and setup files, so that we can analyze their dependencies
      const previewAnnotationSpecifications = this.testManager.previewAnnotations.map(
        (previewAnnotation) => {
          return {
            project: storybookProject ?? this.vitest!.projects[0],
            moduleId:
              typeof previewAnnotation === 'string'
                ? previewAnnotation
                : previewAnnotation.absolute,
          };
        }
      ) as TestSpecification[];
      const setupFilesSpecifications = this.vitest!.projects.flatMap((project) =>
        project.config.setupFiles.map((setupFile) => ({
          project,
          moduleId: setupFile,
        }))
      ) as TestSpecification[];
      const syntheticGlobalTestSpecifications =
        previewAnnotationSpecifications.concat(setupFilesSpecifications);

      const testSpecifications = await this.getStorybookTestSpecifications();
      const allStories = this.getStories();

      let affectsGlobalFiles = false;

      const affectedTestSpecifications = (
        await Promise.all(
          syntheticGlobalTestSpecifications
            .concat(testSpecifications)
            .map(async (testSpecification) => {
              const dependencies = await this.getTestDependencies(testSpecification);
              if (isAffectedByChange(changedFilePath, testSpecification.moduleId, dependencies)) {
                // if the changed file path affects a preview annotation or setup file
                // we mark global files as affected, which triggers a run of _all_ tests
                if (syntheticGlobalTestSpecifications.includes(testSpecification)) {
                  affectsGlobalFiles = true;
                }
                return testSpecification;
              }
            })
        )
      ).filter(Boolean) as TestSpecification[];

      const testSpecificationsToRun = affectsGlobalFiles
        ? testSpecifications
        : affectedTestSpecifications;

      if (!testSpecificationsToRun.length) {
        return;
      }

      const { filteredTestSpecifications, filteredStoryIds } = this.filterTestSpecifications(
        testSpecificationsToRun,
        allStories
      );
      await this.runSpecifications(
        async () => {
          this.testManager.store.setState((s) => ({
            ...s,
            currentRun: { ...s.currentRun, totalTestCount: filteredStoryIds.length },
          }));
          await this.setCoverage(false);
          return filteredTestSpecifications;
        },
        { storyIds: filteredStoryIds, triggeredBy: 'watch' }
      );
    });
  }

  // This is an adaptation of Vitest's own implementation
  // see https://github.com/vitest-dev/vitest/blob/14409088166152c920ce7fa4ad4c0ba57149b869/packages/vitest/src/node/specifications.ts#L171-L198
  private async getTestDependencies(spec: TestSpecification) {
    const deps = new Set<string>();

    const addImports = async (project: TestProject, filepath: string) => {
      if (deps.has(filepath)) {
        return;
      }
      deps.add(filepath);

      const mod = project.vite.moduleGraph.getModuleById(filepath);
      const transformed =
        mod?.ssrTransformResult || (await project.vite.transformRequest(filepath, { ssr: true }));
      if (!transformed) {
        return;
      }

      const dependencies = [...(transformed.deps ?? []), ...(transformed.dynamicDeps ?? [])];

      await Promise.all(
        dependencies.map(async (dep) => {
          const fsPath = dep.startsWith('/@fs/')
            ? dep.slice(process.platform === 'win32' ? 5 : 4)
            : join(project.config.root, dep);

          if (!fsPath.includes('node_modules') && !deps.has(fsPath) && existsSync(fsPath)) {
            await addImports(project, fsPath);
          }
        })
      );
    };

    await addImports(spec.project, spec.moduleId);
    deps.delete(spec.moduleId);

    return deps;
  }

  async registerVitestConfigListener() {
    this.vitest!.vite.watcher.on('change', async (file) => {
      const isConfig = normalize(file) === this.vitest?.vite?.config.configFile;
      if (isConfig) {
        log('Restarting Vitest due to config change');
        await this.restartVitest();
      }
    });
  }

  async setupWatchers() {
    this.resetGlobalTestNamePattern();
    this.vitest!.vite.watcher.removeAllListeners('change');
    this.vitest!.vite.watcher.removeAllListeners('add');
    this.vitest!.vite.watcher.on('change', (file) =>
      this.runAffectedTestsAfterChange(file, 'change')
    );
    this.vitest!.vite.watcher.on('add', (file) => {
      this.runAffectedTestsAfterChange(file, 'add');
    });
    this.registerVitestConfigListener();
  }

  isStorybookProject(project: TestProject) {
    return !!project.config.env?.__STORYBOOK_URL__;
  }
}
