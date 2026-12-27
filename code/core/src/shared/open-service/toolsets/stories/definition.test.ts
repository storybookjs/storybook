import { existsSync, realpathSync } from 'node:fs';

import type { StoryIndex } from 'storybook/internal/types';

import { toJsonSchema } from '@valibot/to-json-schema';
import { vol } from 'memfs';
import { resolve } from 'pathe';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as v from 'valibot';

import {
  OpenServiceGitRefError,
  OpenServiceMissingOriginError,
  OpenServiceModuleGraphUnavailableError,
} from '../../../../server-errors.ts';
import { CHANGE_DETECTION_STATUS_TYPE_ID } from '../../../status-store/index.ts';
import {
  invokeToolsetMethod,
  resolveToolsetDescription,
  type ToolsetCtx,
} from '../../toolset-definition.ts';
import {
  createStoriesToolset,
  type ChangedStoriesOutput,
  type StoriesToolset,
} from './definition.ts';

vi.mock('node:fs', { spy: true });

const index = {
  v: 5,
  entries: {
    'button--primary': {
      type: 'story',
      subtype: 'story',
      id: 'button--primary',
      name: 'Primary',
      title: 'Button',
      importPath: './src/Button.stories.tsx',
      tags: ['story'],
    },
  },
} as StoryIndex;

// Resolved with pathe — the resolver's own path library — so the fixtures match its output on
// Windows too (drive-letter prefix, forward slashes).
const repoRoot = resolve('/repo');
const storybookWorkingDir = resolve(repoRoot, 'packages/ui');
const componentPath = resolve(storybookWorkingDir, 'src/Button.tsx');
/** On disk, but no story reaches it — the "component without stories yet" case. */
const orphanPath = resolve(storybookWorkingDir, 'src/Orphan.tsx');
const themePath = resolve(storybookWorkingDir, 'src/theme.ts');
// Git reports paths relative to the repository root, and the response echoes them in that form.
const changedComponentFile = 'packages/ui/src/Button.tsx';
const changedThemeFile = 'packages/ui/src/theme.ts';
const changedPreviewFile = 'packages/ui/.storybook/preview.tsx';

const buttonStoryHit = { storyFile: './src/Button.stories.tsx', depth: 1 };
const previewUrl = 'http://localhost:6006/?path=/story/button--primary';

const getIndex = vi.fn();
const getChangedFiles = vi.fn();
const getRepoRoot = vi.fn();
const getStatuses = vi.fn();
const graphStatus = vi.fn();
const changeDetectionReadiness = vi.fn();
const storiesForFiles = vi.fn();
const cwd = vi.spyOn(process, 'cwd');
const moduleGraph = {
  queries: {
    status: { loaded: graphStatus },
    changeDetectionReadiness: { loaded: changeDetectionReadiness },
  },
  commands: { storiesForFiles },
};

const storyIndex = { getIndex };
const git = { getChangedFiles, getRepoRoot };
const changeStatuses = { getAll: getStatuses };
// The matcher of `stories: ['<dir>/**/*.stories.*']`.
const storiesIn = (dir: string) => (file: string) =>
  file.startsWith(`${dir}/`) && /\.stories\.[^/]+$/.test(file);
const storybookDirs = {
  configDir: resolve(storybookWorkingDir, '.storybook'),
  getStaticDirs: async () => [
    resolve(storybookWorkingDir, 'public'),
    resolve(storybookWorkingDir, '.storybook/static'),
  ],
  getStoriesMatcher: async () => storiesIn(resolve(storybookWorkingDir, 'src')),
};

let statusesFixture: Record<string, Record<string, unknown>>;
let graphMatchesByFile: Map<string, Array<{ storyFile: string; depth: number }>>;
let cliCtx: ToolsetCtx;
let mcpCtx: ToolsetCtx;
let toolset: StoriesToolset;

function createToolset(): StoriesToolset {
  return createStoriesToolset({ storyIndex, git, changeStatuses, storybookDirs });
}

function runPreview(
  stories: Array<Record<string, unknown>>,
  ctx: ToolsetCtx = cliCtx,
  target: StoriesToolset = toolset
) {
  return invokeToolsetMethod(
    target,
    'preview',
    v.parse(target.methods.preview.input, { stories }),
    ctx
  );
}

function runChanged(
  ctx: ToolsetCtx = cliCtx,
  target: StoriesToolset = toolset,
  input: { since?: string } = {}
) {
  return invokeToolsetMethod(target, 'changed', v.parse(target.methods.changed.input, input), ctx);
}

function runFindByComponent(
  input: Record<string, unknown>,
  ctx: ToolsetCtx = cliCtx,
  target: StoriesToolset = toolset
) {
  return invokeToolsetMethod(
    target,
    'findByComponent',
    v.parse(target.methods.findByComponent.input, input),
    ctx
  );
}

/** Marks a changed file as reachable from a story, which keeps it out of `unreachableFiles`. */
function markReachable(absolutePath: string) {
  graphMatchesByFile.set(absolutePath, [buttonStoryHit]);
}

function markChanged(storyId: string, value: string) {
  statusesFixture[storyId] = {
    [CHANGE_DETECTION_STATUS_TYPE_ID]: { storyId, value },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vol.reset();
  vol.fromNestedJSON({ [componentPath]: '', [orphanPath]: '' });
  vi.mocked(existsSync).mockImplementation((filePath) => vol.existsSync(filePath));
  vi.mocked(realpathSync.native).mockImplementation((filePath) =>
    String(vol.realpathSync(filePath))
  );
  cwd.mockReturnValue(storybookWorkingDir);
  statusesFixture = {};
  graphMatchesByFile = new Map([[componentPath, [buttonStoryHit]]]);
  cliCtx = {
    transport: 'cli',
    origin: 'http://localhost:6006',
    getService: vi.fn(() => moduleGraph) as ToolsetCtx['getService'],
  };
  mcpCtx = { ...cliCtx, transport: 'mcp' };
  getIndex.mockResolvedValue(index);
  getChangedFiles.mockResolvedValue({
    changed: new Set([changedComponentFile]),
    new: new Set([changedThemeFile]),
  });
  getRepoRoot.mockResolvedValue(repoRoot);
  getStatuses.mockImplementation(() => statusesFixture);
  changeDetectionReadiness.mockResolvedValue({ status: 'ready' });
  graphStatus.mockResolvedValue({ value: 'ready' });
  storiesForFiles.mockImplementation(async ({ files }: { files: string[] }) =>
    files.map((file) => graphMatchesByFile.get(file) ?? [])
  );
  toolset = createToolset();
});

afterAll(() => {
  cwd.mockRestore();
  vol.reset();
});

describe('stories.preview', () => {
  it('resolves story ids against the live index', async () => {
    const outcome = await runPreview([{ storyId: 'button--primary' }]);

    expect(outcome.ok).toBe(true);
    expect(outcome.data).toEqual({
      stories: [{ title: 'Button', name: 'Primary', previewUrl }],
      instructions: expect.stringContaining('create the review with'),
    });
    expect(getIndex).toHaveBeenCalledOnce();
  });

  it('reports per-input lookup failures instead of failing the call', async () => {
    const outcome = await runPreview([{ storyId: 'gone--story' }]);

    expect(outcome.ok).toBe(true);
    expect(outcome.data).toEqual({
      stories: [
        {
          input: { storyId: 'gone--story' },
          error: 'No story found for story ID "gone--story"',
        },
      ],
    });
  });

  it('rejects when the adapter has no Storybook origin to build URLs from', async () => {
    await expect(
      runPreview([{ storyId: 'button--primary' }], { ...cliCtx, origin: undefined })
    ).rejects.toBeInstanceOf(OpenServiceMissingOriginError);
  });

  it('reports the story counts it resolved', async () => {
    const outcome = await runPreview([{ storyId: 'button--primary' }, { storyId: 'gone--story' }]);

    expect(outcome.telemetry).toEqual({
      toolset: 'stories',
      tool: 'preview',
      event: 'tool:stories_preview',
      payload: { inputStoryCount: 2, outputStoryCount: 2 },
    });
  });

  describe('rendering', () => {
    it('names the review tool as a CLI command for the CLI', async () => {
      const outcome = await runPreview([{ storyId: 'button--primary' }]);

      expect(outcome.markdown).toEqual([
        previewUrl,
        expect.stringContaining('create the review with **npx storybook tools review create**'),
      ]);
    });

    it('names no harness-specific browser tool in its description or result', async () => {
      const description = resolveToolsetDescription(toolset.methods.preview.description, mcpCtx);
      const outcome = await runPreview([{ storyId: 'button--primary' }], mcpCtx);

      for (const harnessTool of [
        'preview_eval',
        'preview_start',
        'Claude_Browser',
        'browser_navigate',
        'node_repl',
      ]) {
        expect(description).not.toContain(harnessTool);
        expect(String(outcome.markdown)).not.toContain(harnessTool);
      }
    });

    it('appends a review nudge for MCP once a URL resolved', async () => {
      const outcome = await runPreview([{ storyId: 'button--primary' }], mcpCtx);

      expect(outcome.markdown).toEqual([
        previewUrl,
        'These preview links are for iterating or sharing a specific story — they are not how a browse request or a requested review ends. The review-create tool is available in this session: when the user (or the agent instructions of the project) asked for a review, or the user asked to see a set of stories, create the review with **review-create** and link that instead.',
      ]);
      expect(outcome.data.instructions).toContain('create the review with **review-create**');
    });

    it('leaves an all-error result unnudged, since there is nothing to curate or open', async () => {
      const outcome = await runPreview([{ storyId: 'gone--story' }], mcpCtx);

      expect(outcome.markdown).toEqual(['No story found for story ID "gone--story"']);
      expect(outcome.data.instructions).toBeUndefined();
    });
  });
});

describe('stories.changed', () => {
  describe('since a git ref', () => {
    const changedStoryFile = 'packages/ui/src/Button.stories.tsx';
    const storyPath = resolve(storybookWorkingDir, 'src/Button.stories.tsx');

    it('computes the stories from git and the graph, without change detection', async () => {
      // The status store holds the uncommitted changes only; nothing in it for this ref.
      getChangedFiles.mockResolvedValue({
        changed: new Set([changedComponentFile]),
        new: new Set<string>(),
      });

      const outcome = await runChanged(cliCtx, toolset, { since: 'next' });

      expect(getChangedFiles).toHaveBeenCalledExactlyOnceWith('next');
      // The notes and the statuses need the same file; the graph is asked once.
      expect(storiesForFiles.mock.calls.flatMap(([{ files }]) => files)).toEqual([componentPath]);
      expect(getStatuses).not.toHaveBeenCalled();
      expect(changeDetectionReadiness).not.toHaveBeenCalled();
      expect(outcome.data).toEqual({
        stories: [
          {
            storyId: 'button--primary',
            statusValue: 'status-value:modified',
            title: 'Button',
            name: 'Primary',
            importPath: './src/Button.stories.tsx',
          },
        ],
        counts: { new: 0, modified: 1, affected: 0 },
        unreachableFiles: [],
        unreachableFilesTruncated: false,
        pendingFiles: [],
        unindexedStoryFiles: [],
        changedConfigFiles: [],
        since: 'next',
      });
      expect(String(outcome.markdown)).toMatch(
        /^Detected 1 changed story since `next` \(0 new, 1 modified, 0 related\)\./
      );
      expect(outcome.telemetry?.payload).toMatchObject({ storyCount: 1, since: true });
    });

    it('marks the stories of a story file added since the ref as new', async () => {
      getChangedFiles.mockResolvedValue({
        changed: new Set([changedComponentFile]),
        new: new Set([changedStoryFile]),
      });
      graphMatchesByFile.set(storyPath, [{ storyFile: './src/Button.stories.tsx', depth: 0 }]);

      const outcome = await runChanged(cliCtx, toolset, { since: 'next' });

      expect(outcome.data.counts).toEqual({ new: 1, modified: 0, affected: 0 });
    });

    it('marks stories further from the changed file as related', async () => {
      getIndex.mockResolvedValue({
        ...index,
        entries: {
          ...index.entries,
          'form--default': {
            ...index.entries['button--primary'],
            id: 'form--default',
            title: 'Form',
            name: 'Default',
            importPath: './src/Form.stories.tsx',
          },
        },
      });
      graphMatchesByFile.set(componentPath, [
        buttonStoryHit,
        { storyFile: './src/Form.stories.tsx', depth: 2 },
      ]);
      getChangedFiles.mockResolvedValue({
        changed: new Set([changedComponentFile]),
        new: new Set<string>(),
      });

      const outcome = await runChanged(cliCtx, toolset, { since: 'next' });

      expect(
        outcome.data.stories.map((story: ChangedStoriesOutput['stories'][number]) => [
          story.storyId,
          story.statusValue,
        ])
      ).toEqual([
        ['button--primary', 'status-value:modified'],
        ['form--default', 'status-value:affected'],
      ]);
    });

    it('says so when nothing changed since the ref', async () => {
      getChangedFiles.mockResolvedValue({ changed: new Set<string>(), new: new Set<string>() });

      const outcome = await runChanged(cliCtx, toolset, { since: 'next' });

      expect(outcome.data.stories).toEqual([]);
      expect(outcome.markdown).toBe('No new, modified, or related stories detected since `next`.');
    });

    it('rejects an empty ref', () => {
      expect(v.safeParse(toolset.methods.changed.input, { since: '' }).success).toBe(false);
    });

    it('lets a ref that git cannot compare fail the call', async () => {
      const error = new OpenServiceGitRefError({ ref: 'nope', reason: 'unknown' });
      getChangedFiles.mockRejectedValue(error);

      await expect(runChanged(cliCtx, toolset, { since: 'nope' })).rejects.toBe(error);
      expect(error.message).toContain('`nope` is not a known git ref.');
      expect(error.agentFacing).toBe(true);
    });

    it('fails outside a git repository, where a ref cannot be compared', async () => {
      getChangedFiles.mockRejectedValue(new Error('not a git repository'));

      await expect(runChanged(cliCtx, toolset, { since: 'next' })).rejects.toThrow(
        'Cannot list the changes since `next`: this project is not in a git repository, or git is not available.'
      );
    });
  });

  it('enriches change-detection statuses and lists unreachable working-tree files', async () => {
    markChanged('button--primary', 'status-value:modified');

    const outcome = await runChanged();

    expect(outcome.ok).toBe(true);
    expect(outcome.data).toEqual({
      stories: [
        {
          storyId: 'button--primary',
          statusValue: 'status-value:modified',
          title: 'Button',
          name: 'Primary',
          importPath: './src/Button.stories.tsx',
        },
      ],
      counts: { new: 0, modified: 1, affected: 0 },
      unreachableFiles: [changedThemeFile],
      unreachableFilesTruncated: false,
      pendingFiles: [],
      unindexedStoryFiles: [],
      changedConfigFiles: [],
    });
    expect(getStatuses).toHaveBeenCalledOnce();
    expect(cliCtx.getService).toHaveBeenCalledExactlyOnceWith('core/module-graph', {
      internal: true,
    });
  });

  it('rejects with the graph reason rather than reporting zero changes', async () => {
    graphStatus.mockResolvedValue({
      value: 'unavailable',
      reason: 'builder does not support change detection',
    });

    const error = await runChanged().catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(OpenServiceModuleGraphUnavailableError);
    expect((error as Error).message).toBe(
      "Storybook's story dependency graph is unavailable: builder does not support change detection. Make sure the dev server is running with a builder that supports change detection."
    );
    expect(getStatuses).not.toHaveBeenCalled();
  });

  it('rejects when change detection is not ready even if the graph is', async () => {
    changeDetectionReadiness.mockResolvedValue({ status: 'unavailable', reason: 'git timed out' });

    const error = await runChanged().catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(OpenServiceModuleGraphUnavailableError);
    expect((error as Error).message).toContain('change detection is unavailable: git timed out');
    expect(getStatuses).not.toHaveBeenCalled();
  });

  it('rejects when the statuses cannot be read rather than reporting zero changes', async () => {
    const unsynced = new Error('status store did not sync');
    getStatuses.mockRejectedValue(unsynced);

    await expect(runChanged()).rejects.toBe(unsynced);
  });

  it('degrades to "no changes detected" when git is unusable, as the pre-toolset tool did', async () => {
    getChangedFiles.mockRejectedValue(new Error('not a git repository'));
    getRepoRoot.mockRejectedValue(new Error('not a git repository'));

    const outcome = await runChanged(mcpCtx);

    expect(outcome.data.stories).toEqual([]);
    expect(outcome.data.unreachableFiles).toEqual([]);
    expect(outcome.markdown).toBe('No new, modified, or related stories detected.');
  });

  it.each(['not a git repository', 'git is not available'] as const)(
    'degrades to "no changes detected" when change detection is unavailable because %s',
    async (reason) => {
      changeDetectionReadiness.mockResolvedValue({ status: 'unavailable', reason });

      const outcome = await runChanged(mcpCtx);

      expect(outcome.data).toEqual({
        stories: [],
        counts: { new: 0, modified: 0, affected: 0 },
        unreachableFiles: [],
        unreachableFilesTruncated: false,
        pendingFiles: [],
        unindexedStoryFiles: [],
        changedConfigFiles: [],
      });
      expect(outcome.markdown).toBe('No new, modified, or related stories detected.');
      expect(getStatuses).not.toHaveBeenCalled();
    }
  );

  it('lists only changed files that could render in a story as unreachable', async () => {
    getChangedFiles.mockResolvedValue({
      changed: new Set([
        changedThemeFile,
        'packages/ui/vite.config.ts',
        'packages/ui/eslint.config.js',
        'vitest.config.ts',
        'apps/web/next.config.ts',
        'packages/ui/src/Button.test.tsx',
        'packages/ui/src/env.d.ts',
        'packages/ui/public/mockServiceWorker.js',
        'packages/ui/scripts/start.mjs',
        'packages/ui/src/tokens.css',
        'packages/ui/src/__tests__/fixture.tsx',
        'packages/ui/scripts/build.ts',
        'scripts/release.ts',
        '.github/scripts/release.ts',
      ]),
      new: new Set([
        '.agent-eval/mcp/browser-mock.mjs',
        'packages/ui/src/Orphan.tsx',
        'packages/ui/src/theme.config.ts',
        'packages/ui/src/Card.vue',
        'packages/ui/src/legacy.mjs',
      ]),
    });

    const outcome = await runChanged();

    expect(outcome.data.unreachableFiles).toEqual([
      changedThemeFile,
      'packages/ui/src/Orphan.tsx',
      'packages/ui/src/theme.config.ts',
      'packages/ui/src/Card.vue',
    ]);
  });

  describe('when change detection has not processed the latest edit yet', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      getChangedFiles.mockResolvedValue({
        changed: new Set([changedComponentFile]),
        new: new Set(),
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('waits for the scan of a changed file that stories render', async () => {
      getStatuses.mockImplementationOnce(() => ({})).mockImplementationOnce(() => ({}));
      markChanged('button--primary', 'status-value:modified');

      const pending = runChanged(mcpCtx);
      await vi.advanceTimersByTimeAsync(500);
      const outcome = await pending;

      expect(outcome.data.stories.map((story: { storyId: string }) => story.storyId)).toEqual([
        'button--primary',
      ]);
      expect(outcome.data.pendingFiles).toEqual([]);
      expect(getStatuses).toHaveBeenCalledTimes(3);
    });

    it('waits for a story file written a moment ago to reach the index', async () => {
      const storyFile = 'packages/ui/src/Button.stories.tsx';
      getChangedFiles.mockResolvedValue({ changed: new Set(), new: new Set([storyFile]) });
      markReachable(resolve(repoRoot, storyFile));
      storiesForFiles.mockImplementationOnce(async ({ files }: { files: string[] }) =>
        files.map(() => [])
      );
      markChanged('button--primary', 'status-value:new');

      const pending = runChanged(mcpCtx);
      await vi.advanceTimersByTimeAsync(500);
      const outcome = await pending;

      expect(outcome.data.unindexedStoryFiles).toEqual([]);
      expect(outcome.data.stories.map((story: { storyId: string }) => story.storyId)).toEqual([
        'button--primary',
      ]);
    });

    it('lists a story file the index has not picked up in time apart from unreachable files', async () => {
      getChangedFiles.mockResolvedValue({
        changed: new Set(),
        new: new Set(['packages/ui/src/OrderHistory.stories.tsx']),
      });

      const pending = runChanged(mcpCtx);
      await vi.advanceTimersByTimeAsync(5_000);
      const outcome = await pending;

      expect(outcome.data).toMatchObject({
        unreachableFiles: [],
        unindexedStoryFiles: ['packages/ui/src/OrderHistory.stories.tsx'],
      });
      expect(outcome.markdown).toBe(`No new, modified, or related stories detected.

Story files that are not in the story index yet: \`packages/ui/src/OrderHistory.stories.tsx\`. A file written a moment ago takes a moment to index: pass it to \`stories-find-by-component\` for its story IDs. If that finds none, check that the file has stories and matches the \`stories\` globs of the main config. Until it is indexed, the files it imports can show up below as unreachable.`);
    });

    it('lists a story file next to the changed stories it has not reached yet', async () => {
      getChangedFiles.mockResolvedValue({
        changed: new Set(),
        new: new Set(['packages/ui/src/OrderHistory.stories.tsx']),
      });
      markChanged('button--primary', 'status-value:modified');

      const pending = runChanged(mcpCtx);
      await vi.advanceTimersByTimeAsync(5_000);
      const outcome = await pending;

      expect(outcome.data.stories.map((story: { storyId: string }) => story.storyId)).toEqual([
        'button--primary',
      ]);
      expect(outcome.markdown).toContain(
        'Story files that are not in the story index yet: `packages/ui/src/OrderHistory.stories.tsx`.'
      );
    });

    it('classifies a new story file even when more files are unreachable than it lists', async () => {
      const utils = Array.from({ length: 12 }, (_, index) => `packages/ui/src/util${index}.ts`);
      getChangedFiles.mockResolvedValue({
        changed: new Set(utils),
        new: new Set(['packages/ui/src/OrderHistory.stories.tsx']),
      });

      const pending = runChanged(mcpCtx);
      await vi.advanceTimersByTimeAsync(5_000);
      const outcome = await pending;

      expect(outcome.data).toMatchObject({
        unindexedStoryFiles: ['packages/ui/src/OrderHistory.stories.tsx'],
        unreachableFilesTruncated: true,
      });
      expect(outcome.data.unreachableFiles).toHaveLength(10);
    });

    it('waits for a new story file that the stories globs match under another name', async () => {
      const storyToolset = createStoriesToolset({
        storyIndex,
        git,
        changeStatuses,
        storybookDirs: {
          ...storybookDirs,
          getStoriesMatcher: async () => (file) => file.endsWith('.story.tsx'),
        },
      });
      getChangedFiles.mockResolvedValue({
        changed: new Set(),
        new: new Set(['packages/ui/src/OrderHistory.story.tsx']),
      });

      const pending = runChanged(mcpCtx, storyToolset);
      await vi.advanceTimersByTimeAsync(5_000);
      const outcome = await pending;

      expect(outcome.data).toMatchObject({
        unreachableFiles: [],
        unindexedStoryFiles: ['packages/ui/src/OrderHistory.story.tsx'],
      });
    });

    it("does not wait for a story file of another package's Storybook", async () => {
      getChangedFiles.mockResolvedValue({
        changed: new Set(),
        new: new Set(['packages/web/src/Page.stories.tsx']),
      });

      const outcome = await runChanged(mcpCtx);

      expect(outcome.data).toMatchObject({
        unindexedStoryFiles: [],
        unreachableFiles: ['packages/web/src/Page.stories.tsx'],
      });
      expect(getStatuses).toHaveBeenCalledTimes(1);
    });

    it('does not wait for a story file the stories globs leave out of a Storybook at the git root', async () => {
      const rootToolset = createStoriesToolset({
        storyIndex,
        git,
        changeStatuses,
        storybookDirs: {
          configDir: resolve(repoRoot, '.storybook'),
          getStaticDirs: async () => [],
          getStoriesMatcher: async () => storiesIn(resolve(repoRoot, 'src')),
        },
      });
      getChangedFiles.mockResolvedValue({
        changed: new Set(),
        new: new Set(['packages/web/src/Page.stories.tsx']),
      });

      const outcome = await runChanged(mcpCtx, rootToolset);

      expect(outcome.data).toMatchObject({
        unindexedStoryFiles: [],
        unreachableFiles: ['packages/web/src/Page.stories.tsx'],
      });
      expect(getStatuses).toHaveBeenCalledTimes(1);
    });

    it("checks the project's files before story files the stories globs leave out", async () => {
      const rootToolset = createStoriesToolset({
        storyIndex,
        git,
        changeStatuses,
        storybookDirs: {
          configDir: resolve(repoRoot, '.storybook'),
          getStaticDirs: async () => [],
          getStoriesMatcher: async () => storiesIn(resolve(repoRoot, 'src')),
        },
      });
      const otherStories = Array.from(
        { length: 11 },
        (_, index) => `packages/web/src/Page${index}.stories.tsx`
      );
      getChangedFiles.mockResolvedValue({
        changed: new Set([...otherStories, 'src/Button.tsx']),
        new: new Set(),
      });
      markReachable(resolve(repoRoot, 'src/Button.tsx'));

      const pending = runChanged(mcpCtx, rootToolset);
      await vi.advanceTimersByTimeAsync(5_000);
      const outcome = await pending;

      expect(outcome.data.pendingFiles).toEqual(['src/Button.tsx']);
      expect(outcome.data.unreachableFilesTruncated).toBe(true);
    });

    it('names the files when the scan does not finish in time', async () => {
      const pending = runChanged(mcpCtx);
      await vi.advanceTimersByTimeAsync(5_000);
      const outcome = await pending;

      expect(outcome.data.pendingFiles).toEqual([changedComponentFile]);
      expect(outcome.markdown).toBe(`No new, modified, or related stories detected.

Change detection has not processed these changed files yet, although stories render them: \`${changedComponentFile}\`. Pass them to \`stories-find-by-component\` for their story IDs.`);
    });
  });

  it('treats every changed source file as part of the project when Storybook sits at the git root', async () => {
    getRepoRoot.mockResolvedValue(storybookWorkingDir);
    getChangedFiles.mockResolvedValue({
      changed: new Set(['.storybook/preview.tsx', 'vite.config.ts', 'src/theme.ts']),
      new: new Set(['src/theme.config.ts']),
    });

    const outcome = await runChanged();

    expect(outcome.data).toMatchObject({
      changedConfigFiles: ['.storybook/preview.tsx'],
      unreachableFiles: ['src/theme.ts', 'src/theme.config.ts'],
    });
  });

  it('caps the unreachable files and says the list is cut', async () => {
    const orphans = Array.from({ length: 11 }, (_, i) => `packages/ui/src/Orphan${i}.tsx`);
    getChangedFiles.mockResolvedValue({ changed: new Set(orphans), new: new Set() });

    const outcome = await runChanged(mcpCtx);

    expect(outcome.data.unreachableFiles).toEqual(orphans.slice(0, 10));
    expect(outcome.data.unreachableFilesTruncated).toBe(true);
    expect(outcome.markdown).toContain(
      "Coverage sanity check (first 10 files): the working tree also contains modified file(s) that aren't reachable from any story (no static import path connects them), so this result can miss stories they affect:"
    );
  });

  it('does not mark exactly 10 files as truncated', async () => {
    const orphans = Array.from({ length: 10 }, (_, i) => `packages/ui/src/Orphan${i}.tsx`);
    getChangedFiles.mockResolvedValue({ changed: new Set(orphans), new: new Set() });

    const outcome = await runChanged();

    expect(outcome.data.unreachableFilesTruncated).toBe(false);
    expect(outcome.markdown).not.toContain('(first');
  });

  it("lists this Storybook project's unreachable files before other packages'", async () => {
    getChangedFiles.mockResolvedValue({
      changed: new Set(['apps/api/src/server.ts']),
      new: new Set([changedThemeFile]),
    });

    const outcome = await runChanged();

    expect(outcome.data.unreachableFiles).toEqual([changedThemeFile, 'apps/api/src/server.ts']);
  });

  it('reports changed config files that apply to every story, not as unreachable', async () => {
    getChangedFiles.mockResolvedValue({
      changed: new Set([
        changedPreviewFile,
        'packages/ui/.storybook/main.ts',
        'packages/ui/.storybook/manager.ts',
        'packages/ui/.storybook/tsconfig.json',
        'packages/ui/.storybook/preview.test.ts',
        'packages/ui/.storybook/env.d.ts',
        'packages/ui/.storybook/static/mockServiceWorker.js',
      ]),
      new: new Set([
        'packages/ui/.storybook/decorators.tsx',
        'packages/ui/.storybook/preview-head.html',
        'packages/ui/.storybook/preview.css',
      ]),
    });

    const outcome = await runChanged();

    expect(outcome.data.changedConfigFiles).toEqual([
      changedPreviewFile,
      'packages/ui/.storybook/decorators.tsx',
      'packages/ui/.storybook/preview-head.html',
      'packages/ui/.storybook/preview.css',
    ]);
    expect(outcome.data.unreachableFiles).toEqual([]);
  });

  it('anchors Git-relative paths at the repository root, not the Storybook working directory', async () => {
    await runChanged();

    expect(storiesForFiles).toHaveBeenCalledWith({ files: [componentPath, themePath] });
  });

  it('reports the per-status counts', async () => {
    markChanged('button--primary', 'status-value:new');

    const outcome = await runChanged();

    expect(outcome.telemetry).toEqual({
      toolset: 'stories',
      tool: 'changed',
      event: 'tool:stories_changed',
      payload: { storyCount: 1, newStoryCount: 1, modifiedStoryCount: 0, affectedStoryCount: 0 },
    });
  });

  describe('rendering', () => {
    it('renders the same bucketed report for the CLI as for MCP, apart from tool names', async () => {
      markChanged('button--primary', 'status-value:new');
      const outcome = await runChanged();
      const mcpOutcome = await runChanged(mcpCtx);

      expect(outcome.markdown).toContain(
        'Detected 1 changed story (1 new, 0 modified, 0 related).'
      );
      expect(outcome.markdown).toBe(
        String(mcpOutcome.markdown)
          .replaceAll('skills ui-review --mcp', 'skills ui-review')
          .replaceAll('review-create', 'npx storybook tools review create')
          .replaceAll('stories-find-by-component', 'npx storybook tools stories find-by-component')
      );
    });

    it('names no skill command for the SDK, which has no shell', async () => {
      markChanged('button--primary', 'status-value:new');
      const outcome = await runChanged({ ...cliCtx, transport: 'sdk' });

      expect(outcome.markdown).not.toContain('storybook skills');
      expect(outcome.markdown).toContain(
        'the stories of the change, call **review.create** curating'
      );
    });

    it('points MCP at the review tool as the next step', async () => {
      markChanged('button--primary', 'status-value:new');
      markReachable(themePath);
      const outcome = await runChanged(mcpCtx);

      expect(outcome.markdown).toBe(
        `Detected 1 changed story (1 new, 0 modified, 0 related).

New stories:
- \`button--primary\`: Button / Primary (\`./src/Button.stories.tsx\`)

Next: when the user (or the agent instructions of the project) asked for a review, or the user asked to see the stories of the change, run \`npx storybook skills ui-review --mcp\` first if you have not yet, then call **review-create** curating these story IDs. A review shows the stories as they are when it is created, so an edit after it needs a new review; individual preview URLs do not replace it. A change with no visible effect, such as to a callback, tests or types, gets no review: say that nothing visible changed. This list covers your edits so far.`
      );
    });

    it('lists the config line and the coverage gap after the stories and ends on the next step', async () => {
      markChanged('button--primary', 'status-value:new');
      getChangedFiles.mockResolvedValue({
        changed: new Set([changedComponentFile, changedPreviewFile]),
        new: new Set([changedThemeFile]),
      });
      const outcome = await runChanged(mcpCtx);

      expect(outcome.markdown).toBe(
        `Detected 1 changed story (1 new, 0 modified, 0 related).

New stories:
- \`button--primary\`: Button / Primary (\`./src/Button.stories.tsx\`)

Changed files in the Storybook config directory, which can affect every story: \`${changedPreviewFile}\`.

Coverage sanity check: the working tree also contains modified file(s) that aren't reachable from any story (no static import path connects them), so this result can miss stories they affect: \`${changedThemeFile}\`. A component: write its stories, or tell the user. A file used without an import, such as a CSS-variable token: pass the components that use it to \`stories-find-by-component\`. Anything else, such as an app entry file: leave it out of the review. Never invent story IDs to fill the gap.

Next: when the user (or the agent instructions of the project) asked for a review, or the user asked to see the stories of the change, run \`npx storybook skills ui-review --mcp\` first if you have not yet, then call **review-create** curating these story IDs and any you found for the files listed above. A review shows the stories as they are when it is created, so an edit after it needs a new review; individual preview URLs do not replace it. A change with no visible effect, such as to a callback, tests or types, gets no review: say that nothing visible changed. This list covers your edits so far.`
      );
    });

    describe('when the changed stories do not fit in one tool result', () => {
      const storiesPerFile = 10;

      function markRelated(fileCount: number) {
        const entries: StoryIndex['entries'] = {};
        for (let file = 0; file < fileCount; file++) {
          const component = `component-${String(file).padStart(4, '0')}`;
          for (let story = 0; story < storiesPerFile; story++) {
            const id = `${component}--story-${story}`;
            entries[id] = {
              ...index.entries['button--primary'],
              id,
              title: component,
              name: `Story ${story}`,
              importPath: `./src/${component}.stories.tsx`,
            };
            markChanged(id, 'status-value:affected');
          }
        }
        getIndex.mockResolvedValue({ ...index, entries: { ...index.entries, ...entries } });
      }

      const listedIds = (markdown: string) => markdown.match(/^- `[^`]+--[^`]+`/gm) ?? [];

      it('sums up the stories it leaves out per story file and names the tool that lists them', async () => {
        markRelated(50);

        const outcome = await runChanged(mcpCtx);
        const markdown = String(outcome.markdown);
        const listed = listedIds(markdown).length;

        expect(listed).toBeGreaterThan(0);
        expect(listed).toBeLessThan(500);
        expect(markdown).toMatch(
          new RegExp(
            `^Detected 500 changed stories \\(0 new, 0 modified, 500 related\\)\\. Only the first ${listed} are listed by ID`
          )
        );
        expect(markdown).toContain(
          `${500 - listed} more stories, by story file. Pass a story file to \`stories-find-by-component\` for its story IDs:`
        );
        expect(markdown).toContain(
          '- `./src/component-0049.stories.tsx`: component-0049 (10 stories)'
        );
      });

      it('lists new and modified stories by ID before related ones', async () => {
        markRelated(50);
        markChanged('component-0049--story-8', 'status-value:modified');
        markChanged('component-0049--story-9', 'status-value:new');

        const outcome = await runChanged(mcpCtx);

        expect(listedIds(String(outcome.markdown)).slice(0, 3)).toEqual([
          '- `component-0049--story-9`',
          '- `component-0049--story-8`',
          '- `component-0000--story-0`',
        ]);
      });

      it('stays within the limit when even the story files do not fit', async () => {
        markRelated(1000);

        const outcome = await runChanged(mcpCtx);
        const markdown = String(outcome.markdown);

        const inListedFiles = [...markdown.matchAll(/^- `[^`]+`: \S+ \((\d+) stor(?:y|ies)\)$/gm)];
        const [, restStories, restFiles] =
          markdown.match(/\n\+(\d+) more stories in (\d+) story files\./) ?? [];

        expect(markdown.length).toBeLessThan(45_000);
        expect(
          listedIds(markdown).length +
            inListedFiles.reduce((total, [, count]) => total + Number(count), 0) +
            Number(restStories)
        ).toBe(10_000);
        expect(Number(restFiles)).toBe(Number(restStories) / storiesPerFile);
      });

      it('returns every story as data', async () => {
        markRelated(1000);

        const outcome = await runChanged(mcpCtx);

        expect(outcome.data.stories).toHaveLength(10_000);
      });
    });

    it('tells MCP which changed files no story covers when nothing changed', async () => {
      getChangedFiles.mockResolvedValue({
        changed: new Set([changedPreviewFile]),
        new: new Set([changedThemeFile]),
      });

      const outcome = await runChanged(mcpCtx);

      expect(outcome.markdown).toBe(
        `No new, modified, or related stories detected.

Changed files in the Storybook config directory, which can affect every story: \`${changedPreviewFile}\`.

Coverage sanity check: the working tree also contains modified file(s) that aren't reachable from any story (no static import path connects them), so this result can miss stories they affect: \`${changedThemeFile}\`. A component: write its stories, or tell the user. A file used without an import, such as a CSS-variable token: pass the components that use it to \`stories-find-by-component\`. Anything else, such as an app entry file: leave it out of the review. Never invent story IDs to fill the gap.`
      );
    });
  });
});

describe('stories.findByComponent', () => {
  it('returns index-backed matches together with the ceiling that was applied', async () => {
    const outcome = await runFindByComponent({ componentPaths: [componentPath] });

    expect(outcome.ok).toBe(true);
    expect(outcome.data).toEqual({
      maxDistance: 3,
      results: [
        {
          componentPath,
          matches: [
            {
              storyId: 'button--primary',
              title: 'Button',
              name: 'Primary',
              importPath: './src/Button.stories.tsx',
              distance: 1,
            },
          ],
        },
      ],
    });
    expect(cliCtx.getService).toHaveBeenCalledWith('core/module-graph', { internal: true });
    expect(storiesForFiles).toHaveBeenCalledWith({ files: [componentPath] });
  });

  it('echoes a caller-supplied ceiling', async () => {
    const outcome = await runFindByComponent({ componentPaths: [componentPath], maxDistance: 1 });

    expect(outcome.data).toMatchObject({ maxDistance: 1 });
  });

  it('rejects with the graph reason rather than answering "no stories"', async () => {
    graphStatus.mockResolvedValue({
      value: 'unavailable',
      reason: 'builder does not support change detection',
    });

    const error = await runFindByComponent({ componentPaths: [componentPath] }).catch(
      (reason: unknown) => reason
    );

    expect(error).toBeInstanceOf(OpenServiceModuleGraphUnavailableError);
    // The adapter hands this message straight to the agent, so it must name both the
    // adapter-specific cause the service reported and the remedy that cause does not say.
    expect((error as Error).message).toBe(
      "Storybook's story dependency graph is unavailable: builder does not support change detection. Make sure the dev server is running with a builder that supports change detection."
    );
  });

  it('reports how many of the requested components matched', async () => {
    const outcome = await runFindByComponent({ componentPaths: [componentPath, orphanPath] });

    expect(outcome.telemetry).toEqual({
      toolset: 'stories',
      tool: 'find-by-component',
      event: 'tool:stories_findByComponent',
      payload: { componentCount: 2, matchedComponentCount: 1, totalMatchCount: 1, maxDistance: 3 },
    });
  });

  describe('rendering', () => {
    it('renders the same distance buckets for the CLI as for MCP', async () => {
      const outcome = await runFindByComponent({ componentPaths: [componentPath] });
      const mcpOutcome = await runFindByComponent({ componentPaths: [componentPath] }, mcpCtx);

      expect(outcome.markdown).toBe(mcpOutcome.markdown);
    });

    it('renders distance buckets without headings for MCP', async () => {
      const outcome = await runFindByComponent({ componentPaths: [componentPath] }, mcpCtx);

      expect(outcome.markdown).toBe(
        `${componentPath}:
→ 1 story across 1 component, distances 1..1 (d1=1)
distance 1:
  - \`button--primary\`: Button / Primary (\`./src/Button.stories.tsx\`)`
      );
    });

    it('tells MCP to re-check a path that does not exist on disk', async () => {
      const outcome = await runFindByComponent({ componentPaths: [themePath] }, mcpCtx);

      expect(outcome.markdown).toBe(
        `${themePath}: path does not exist on disk — re-check the path you sent.`
      );
    });
  });
});

describe('descriptions', () => {
  it('names sibling tools the way an MCP client calls them', () => {
    expect(resolveToolsetDescription(toolset.methods.changed.description, mcpCtx)).toContain(
      'stories-find-by-component'
    );
  });

  it('names sibling tools as CLI commands', () => {
    expect(resolveToolsetDescription(toolset.methods.changed.description, cliCtx)).toContain(
      'npx storybook tools stories find-by-component'
    );
  });

  it('describes preview as a mid-loop tool', () => {
    expect(resolveToolsetDescription(toolset.methods.preview.description, mcpCtx))
      .toBe(`Use this tool to get Storybook preview URLs while iterating on a specific story, or when the user asks for a direct link to one.
Do not end browse requests or a review that was asked for with these links — create a curated review with review-create instead (passing changedFiles: [] when no code changed) and link that.`);

    expect(resolveToolsetDescription(toolset.methods.preview.description, cliCtx))
      .toBe(`Use this tool to get Storybook preview URLs while iterating on a specific story, or when the user asks for a direct link to one.
Do not end browse requests or a review that was asked for with these links — create a curated review with npx storybook tools review create instead (passing changedFiles: [] when no code changed) and link that.`);
  });

  it('keeps review-create out of the static preview output schema', () => {
    const serialized = JSON.stringify(
      toJsonSchema(toolset.methods.preview.output as never, { errorMode: 'ignore' })
    );
    expect(serialized).not.toContain('review-create');
    expect(serialized).toContain('Direct URL to open the story preview');
  });

  it('offers the review page as a hand-off target', () => {
    expect(
      resolveToolsetDescription(toolset.methods.findByComponent.description, mcpCtx)
    ).toContain('hand these to stories-preview or review-create');
  });
});
