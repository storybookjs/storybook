import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestResult } from 'vitest/node';

import { Tag, experimental_MockUniversalStore } from 'storybook/internal/core-server';
import type {
  Options,
  StatusStoreByTypeId,
  StoryIndex,
  TestProviderStoreById,
} from 'storybook/internal/types';

import {
  createTestProviderStore,
  UNIVERSAL_TEST_PROVIDER_STORE_OPTIONS,
  type TestProviderStateByProviderId,
  type TestProviderStoreEvent,
} from '../../../../core/src/shared/test-provider-store/index.ts';
import { MockUniversalStore } from '../../../../core/src/shared/universal-store/mock.ts';

import path from 'pathe';
import type { Report } from 'storybook/preview-api';

import {
  STATUS_TYPE_ID_A11Y,
  STATUS_TYPE_ID_COMPONENT_TEST,
  STORYBOOK_TEST_PROVIDE_KEY,
  storeOptions,
} from '../constants.ts';
import type { StoreEvent, StoreState } from '../types.ts';
import { TestManager, type TestManagerOptions } from './test-manager.ts';
import { DOUBLE_SPACES } from './vitest-manager.ts';

const setTestNamePattern = vi.hoisted(() => vi.fn());
const cleanCoverage = vi.hoisted(() => vi.fn(async () => {}));
const vitest = vi.hoisted(() => ({
  projects: [{ config: { env: {} }, matchesTestGlob: vi.fn(() => false) }] as any[],
  standalone: vi.fn(),
  init: vi.fn(),
  close: vi.fn(),
  onCancel: vi.fn(),
  logger: {
    clearHighlightCache: vi.fn(),
  },
  provide: vi.fn(),
  runTestSpecifications: vi.fn(),
  cancelCurrentRun: vi.fn(async () => {}),
  waitForTestRunEnd: vi.fn(async () => {}),
  enableCoverage: vi.fn(),
  createCoverageProvider: vi.fn(async () => ({ clean: cleanCoverage })),
  disableCoverage: vi.fn(),
  globTestSpecifications: vi.fn(),
  getModuleProjects: vi.fn(() => []),
  setGlobalTestNamePattern: setTestNamePattern,
  vite: {
    watcher: {
      removeAllListeners: vi.fn(),
      on: vi.fn(),
    },
    moduleGraph: {
      getModulesByFile: () => [],
      invalidateModule: vi.fn(),
    },
  },
  config: {
    coverage: { enabled: false },
  },
}));

const mockVitestVersion = vi.hoisted(() => ({ value: '4.1.6' }));
const mockCreateVitest = vi.fn();

vi.mock('vitest/node', () => ({
  createVitest: mockCreateVitest,
  get version() {
    return mockVitestVersion.value;
  },
}));

// Use the mock function directly
const createVitest = mockCreateVitest;

beforeEach(() => {
  vi.clearAllMocks();
  cleanCoverage.mockReset();
  mockVitestVersion.value = '4.1.6';
  mockStore.setState(() => storeOptions.initialState);
  vitest.projects = [{ config: { env: {} }, matchesTestGlob: vi.fn(() => false) }];
  vitest.config.coverage.enabled = false;
  createVitest.mockResolvedValue(vitest);
  vitest.runTestSpecifications.mockResolvedValue({ testModules: [], unhandledErrors: [] });
});

const mockIndex = {
  v: 5,
  entries: {
    'story--one': {
      type: 'story',
      subtype: 'story',
      id: 'story--one',
      name: 'One',
      title: 'story/one',
      importPath: 'path/to/file',
      tags: [Tag.TEST],
    },
    'another--one': {
      type: 'story',
      subtype: 'story',
      id: 'another--one',
      name: 'One',
      title: 'another/one',
      importPath: 'path/to/another/file',
      tags: [Tag.TEST],
    },
    'story--two': {
      type: 'story',
      subtype: 'story',
      id: 'story--two',
      name: 'Two',
      title: 'story/two',
      importPath: 'path/to/file',
      tags: [Tag.TEST],
    },
    'another--two': {
      type: 'story',
      subtype: 'story',
      id: 'another--two',
      name: 'Two B',
      title: 'another/two',
      importPath: 'path/to/another/file',
      tags: [Tag.TEST],
    },
    'parent--story': {
      type: 'story',
      subtype: 'story',
      id: 'parent--story',
      name: 'Parent story',
      title: 'parent/story',
      importPath: 'path/to/parent/file',
      tags: [Tag.TEST],
    },
    'parent--story:test': {
      type: 'story',
      subtype: Tag.TEST,
      id: 'parent--story:test',
      name: 'Test name',
      title: 'parent/story',
      parent: 'parent--story',
      importPath: 'path/to/parent/file',
      tags: [Tag.TEST, Tag.TEST_FN],
    },
  },
} as StoryIndex;

const mockStore = new experimental_MockUniversalStore<StoreState, StoreEvent>(storeOptions, vi);
const startWithIndex = async () => {
  const testManager = await TestManager.start(options);
  testManager.storyIndex = mockIndex;
  return testManager;
};

const mockComponentTestStatusStore: StatusStoreByTypeId = {
  set: vi.fn(),
  getAll: vi.fn(),
  onAllStatusChange: vi.fn(),
  onSelect: vi.fn(),
  unset: vi.fn(),
  typeId: STATUS_TYPE_ID_COMPONENT_TEST,
};
const mockA11yStatusStore: StatusStoreByTypeId = {
  set: vi.fn(),
  getAll: vi.fn(),
  onAllStatusChange: vi.fn(),
  onSelect: vi.fn(),
  unset: vi.fn(),
  typeId: STATUS_TYPE_ID_A11Y,
};
const mockTestProviderStore: TestProviderStoreById = {
  getState: vi.fn(),
  setState: vi.fn(),
  settingsChanged: vi.fn(),
  onRunAll: vi.fn(),
  onClearAll: vi.fn(),
  runWithState: vi.fn((callback) => callback()),
  testProviderId: 'test-provider-id',
};

const tests = [
  {
    project: {
      config: { env: { __STORYBOOK_URL__: 'http://localhost:6006' } },
    },
    moduleId: path.join(process.cwd(), 'path/to/file'),
  },
  {
    project: {
      config: { env: { __STORYBOOK_URL__: 'http://localhost:6006' } },
    },
    moduleId: path.join(process.cwd(), 'path/to/another/file'),
  },
];

const options: TestManagerOptions = {
  store: mockStore,
  componentTestStatusStore: mockComponentTestStatusStore,
  a11yStatusStore: mockA11yStatusStore,
  testProviderStore: mockTestProviderStore,
  onError: (message, error) => {
    throw error;
  },
  onReady: vi.fn(),
  storybookOptions: {
    configDir: '.storybook',
  } as Options,
  previewAnnotations: [],
};

const createProviderStore = () =>
  createTestProviderStore({
    universalTestProviderStore: new MockUniversalStore<
      TestProviderStateByProviderId,
      TestProviderStoreEvent
    >(UNIVERSAL_TEST_PROVIDER_STORE_OPTIONS),
  }).getTestProviderStoreById('component-tests');

describe('TestManager', () => {
  it('keeps stopped runs neutral after partial passing results and allows the next run to succeed', async () => {
    const provider = createProviderStore();
    const testManager = await TestManager.start({ ...options, testProviderStore: provider });
    let finishRun!: () => void;
    const pendingRun = new Promise<void>((resolve) => {
      finishRun = resolve;
    });
    vi.spyOn(testManager.vitestManager, 'cancelCurrentRun').mockImplementation(async () => {
      expect(mockStore.getState().cancelling).toBe(true);
      finishRun();
      await pendingRun;
    });

    const run = testManager.runTestsWithState({
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestModuleCollected(2);
        testManager.onTestCaseResult({
          storyId: 'story--one',
          testResult: { state: 'passed', errors: [] },
        });
        await pendingRun;
        testManager.onTestRunEnd({ totalTestCount: 2, unhandledErrors: [] });
      },
    });
    await vi.waitFor(() => expect(provider.getState()).toBe('test-provider-state:running'));
    await testManager.handleCancelEvent();
    await run;

    await vi.waitFor(() => expect(provider.getState()).toBe('test-provider-state:pending'));
    expect(mockStore.getState().currentRun.componentTestCount).toEqual({ success: 1, error: 0 });
    expect(mockStore.getState().currentRun.totalTestCount).toBe(2);
    expect(mockStore.getState().cancelling).toBe(false);

    await testManager.runTestsWithState({ triggeredBy: 'global', callback: async () => {} });
    await vi.waitFor(() => expect(provider.getState()).toBe('test-provider-state:succeeded'));
  });

  it('keeps failed execution crashed even when Stop was requested', async () => {
    const provider = createProviderStore();
    const testManager = await TestManager.start({ ...options, testProviderStore: provider });
    let failRun!: (error: Error) => void;
    const pendingRun = new Promise<void>((_, reject) => {
      failRun = reject;
    });
    vi.spyOn(testManager.vitestManager, 'cancelCurrentRun').mockImplementation(async () => {
      failRun(new Error('Runner crashed while stopping'));
    });
    const run = testManager.runTestsWithState({
      triggeredBy: 'global',
      callback: () => pendingRun,
    });
    await vi.waitFor(() => expect(provider.getState()).toBe('test-provider-state:running'));
    await testManager.handleCancelEvent();
    await run;
    await vi.waitFor(() => expect(provider.getState()).toBe('test-provider-state:crashed'));
  });

  it('initializes Vitest without running tests', async () => {
    await TestManager.start(options);
    expect(vitest.standalone).toHaveBeenCalledOnce();
    expect(vitest.init).not.toHaveBeenCalled();
    expect(vitest.runTestSpecifications).not.toHaveBeenCalled();
  });

  it.each(['3.2.4', '4.0.0'])(
    'initializes Vitest %s without standalone or running tests',
    async (version) => {
      mockVitestVersion.value = version;
      const { standalone, ...legacyVitest } = vitest;
      createVitest.mockResolvedValue(legacyVitest);

      await TestManager.start(options);

      expect(legacyVitest.init).toHaveBeenCalledOnce();
      expect(standalone).not.toHaveBeenCalled();
      expect(legacyVitest.runTestSpecifications).not.toHaveBeenCalled();
    }
  );

  it('should create a vitest instance', async () => {
    new TestManager(options);
    await vi.waitFor(() => {
      expect(createVitest).toHaveBeenCalled();
    });
  });

  it('should call onReady callback', async () => {
    new TestManager(options);
    await vi.waitFor(() => {
      expect(options.onReady).toHaveBeenCalled();
    });
  });

  it('TestManager.start should start vitest and resolve when ready', async () => {
    const testManager = await startWithIndex();

    expect(testManager).toBeInstanceOf(TestManager);
    expect(createVitest).toHaveBeenCalled();
  });

  it('should handle run request', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();
    expect(createVitest).toHaveBeenCalledTimes(1);

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        triggeredBy: 'global',
      },
    });
    expect(createVitest).toHaveBeenCalledTimes(1);
    expect(vitest.provide).toHaveBeenCalledWith(STORYBOOK_TEST_PROVIDE_KEY, {
      coverage: false,
      a11y: false,
    });
    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests, true);
  });

  describe('story files Vitest has not picked up yet', () => {
    // A story file created outside the Vite root after startup: Storybook indexes it, but Vitest's
    // cached test file list doesn't contain it because its watcher never reported the file.
    const newFile = path.join(process.cwd(), 'path/to/new/file');
    const indexWithNewFile = {
      ...mockIndex,
      entries: {
        ...mockIndex.entries,
        'new--story': {
          type: 'story',
          subtype: 'story',
          id: 'new--story',
          name: 'Story',
          title: 'new',
          importPath: 'path/to/new/file',
          tags: [Tag.TEST],
        },
      },
    } as StoryIndex;

    /** A project that, like Vitest's, adds matching files to its cached test file list. */
    const createProject = (
      env: Record<string, string>,
      {
        initialFiles = [],
        matches = () => true,
      }: { initialFiles?: string[]; matches?: (moduleId: string) => boolean } = {}
    ) => {
      const files = new Set(initialFiles);
      const project: any = {
        config: { env, root: process.cwd(), setupFiles: [] },
        files,
        matchesTestGlob: vi.fn((moduleId: string) => {
          if (files.has(moduleId)) {
            return true;
          }
          if (!matches(moduleId)) {
            return false;
          }
          files.add(moduleId);
          return true;
        }),
        vite: {
          moduleGraph: {
            getModuleById: vi.fn(),
            getModulesByFile: vi.fn(() => []),
            invalidateModule: vi.fn(),
          },
          transformRequest: vi.fn(),
        },
      };
      return project;
    };
    const storybookEnv = { __STORYBOOK_URL__: 'http://localhost:6006' };
    const knownFiles = tests.map((test) => test.moduleId);

    const useProjects = (...projects: any[]) => {
      vitest.projects = projects;
      // One spec per project and file, like Vitest's own globTestSpecifications
      vitest.globTestSpecifications.mockImplementation(() =>
        projects.flatMap((project) =>
          [...project.files].map((moduleId: string) => ({ project, moduleId }))
        )
      );
    };

    it('runs a story file that was added to the index after startup', async () => {
      const project = createProject(storybookEnv, { initialFiles: knownFiles });
      useProjects(project);
      const testManager = await startWithIndex();

      testManager.storyIndex = indexWithNewFile;
      expect(project.matchesTestGlob).toHaveBeenCalledWith(newFile);

      await testManager.handleTriggerRunEvent({
        type: 'TRIGGER_RUN',
        payload: { storyIds: ['story--one', 'new--story'], triggeredBy: 'global' },
      });

      expect(vitest.runTestSpecifications).toHaveBeenCalledWith(
        [
          { project, moduleId: knownFiles[0] },
          { project, moduleId: newFile },
        ],
        true
      );
    });

    it('registers the new file with every Storybook project, not just the first one', async () => {
      // The file is already cached by the first Storybook project and by a non-Storybook project
      const first = createProject(storybookEnv, { initialFiles: [...knownFiles, newFile] });
      const second = createProject(storybookEnv, { initialFiles: knownFiles });
      const other = createProject({}, { initialFiles: [newFile] });
      useProjects(first, second, other);
      const testManager = await startWithIndex();

      testManager.storyIndex = indexWithNewFile;
      expect(other.matchesTestGlob).not.toHaveBeenCalled();

      await testManager.handleTriggerRunEvent({
        type: 'TRIGGER_RUN',
        payload: { storyIds: ['new--story'], triggeredBy: 'global' },
      });

      expect(vitest.runTestSpecifications).toHaveBeenCalledWith(
        [
          { project: first, moduleId: newFile },
          { project: second, moduleId: newFile },
        ],
        true
      );
    });

    it('does not run an indexed file that the Vitest test globs exclude', async () => {
      const project = createProject(storybookEnv, {
        initialFiles: knownFiles,
        matches: (moduleId) => moduleId !== newFile,
      });
      useProjects(project);
      const testManager = await startWithIndex();

      testManager.storyIndex = indexWithNewFile;

      await testManager.handleTriggerRunEvent({
        type: 'TRIGGER_RUN',
        payload: { storyIds: ['new--story'], triggeredBy: 'global' },
      });

      expect(vitest.runTestSpecifications).toHaveBeenCalledWith([], true);
    });

    it('keeps going when checking one file against the test globs throws', async () => {
      const project = createProject(storybookEnv, { initialFiles: knownFiles });
      const matchesTestGlob = project.matchesTestGlob;
      project.matchesTestGlob = vi.fn((moduleId: string) => {
        if (moduleId === newFile) {
          throw new Error('ENOENT: no such file or directory');
        }
        return matchesTestGlob(moduleId);
      });
      useProjects(project);
      const testManager = await startWithIndex();

      expect(() => {
        testManager.storyIndex = indexWithNewFile;
      }).not.toThrow();

      await testManager.handleTriggerRunEvent({
        type: 'TRIGGER_RUN',
        payload: { storyIds: ['story--one', 'new--story'], triggeredBy: 'global' },
      });

      expect(vitest.runTestSpecifications).toHaveBeenCalledWith(
        [{ project, moduleId: knownFiles[0] }],
        true
      );
    });

    it('includes the new file when a watch-mode change reruns all tests', async () => {
      const previewFile = path.join(process.cwd(), '.storybook/preview.ts');
      const project = createProject(storybookEnv, { initialFiles: knownFiles });
      useProjects(project);
      const testManager = await TestManager.start({
        ...options,
        previewAnnotations: [previewFile],
      });
      testManager.storyIndex = mockIndex;
      mockStore.setState((s) => ({ ...s, watching: true }));
      vi.spyOn(testManager.vitestManager as any, 'getTestDependencies').mockResolvedValue(
        new Set()
      );

      testManager.storyIndex = indexWithNewFile;
      // Changing a preview annotation affects every story, so all tests rerun
      await testManager.vitestManager.runAffectedTestsAfterChange(previewFile, 'change');

      expect(vitest.runTestSpecifications).toHaveBeenLastCalledWith(
        expect.arrayContaining([{ project, moduleId: newFile }]),
        false
      );
    });
  });
  it('should provide merged config override before running tests', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        triggeredBy: 'external:actor',
        configOverride: {
          coverage: false,
          a11y: true,
          customFlag: 'custom-value',
        },
      },
    });

    expect(vitest.provide).toHaveBeenLastCalledWith(STORYBOOK_TEST_PROVIDE_KEY, {
      coverage: false,
      a11y: true,
      customFlag: 'custom-value',
    });
  });

  it('should refresh provided config before watch-triggered reruns', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    vitest.projects = [
      {
        config: {
          env: { __STORYBOOK_URL__: 'http://localhost:6006' },
          root: process.cwd(),
          setupFiles: [],
        },
        matchesTestGlob: vi.fn(),
        vite: {
          moduleGraph: {
            getModuleById: vi.fn(),
            getModulesByFile: vi.fn(() => []),
            invalidateModule: vi.fn(),
          },
          transformRequest: vi.fn(),
        },
      },
    ] as any;

    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        triggeredBy: 'global',
      },
    });

    vitest.provide.mockClear();
    mockStore.setState((s) => ({
      ...s,
      watching: true,
      config: { coverage: false, a11y: true },
    }));

    vi.spyOn(testManager.vitestManager as any, 'getTestDependencies').mockResolvedValue(new Set());

    await testManager.vitestManager.runAffectedTestsAfterChange(tests[0].moduleId, 'change');

    expect(vitest.provide).toHaveBeenCalledWith(STORYBOOK_TEST_PROVIDE_KEY, {
      coverage: false,
      a11y: true,
    });
    expect(vitest.runTestSpecifications).toHaveBeenLastCalledWith(tests.slice(0, 1), false);
  });

  it('should start every Vitest project of the config dir', async () => {
    vi.stubEnv('STORYBOOK_CONFIG_DIR', '/repo/.storybook');
    try {
      await startWithIndex();
    } finally {
      vi.unstubAllEnvs();
    }

    expect(createVitest).toHaveBeenCalledWith(
      Tag.TEST,
      expect.objectContaining({
        project: ['storybook:/repo/.storybook', 'storybook:/repo/.storybook:*'],
      })
    );
  });

  describe('a story that runs in several projects', () => {
    const result = (state: 'passed' | 'failed') => ({
      storyId: 'story--one',
      testResult: { state, errors: [] } as unknown as TestResult,
      reports: [{ type: 'a11y', status: state, result: { id: state } } as Report],
    });
    const run = async (testManager: TestManager, states: ('passed' | 'failed')[], flush = false) =>
      testManager.runTestsWithState({
        triggeredBy: 'global',
        callback: async () => {
          for (const state of states) {
            testManager.onTestCaseResult(result(state));
            if (flush) {
              testManager.throttledFlushTestCaseResults.flush();
            }
          }
          testManager.onTestRunEnd({ totalTestCount: states.length, unhandledErrors: [] });
        },
      });
    const lastValue = (store: StatusStoreByTypeId) =>
      vi
        .mocked(store.set)
        .mock.calls.flatMap(([statuses]) => statuses)
        .at(-1)?.value;

    it.each([
      { states: ['failed', 'passed'] as const, flush: false },
      { states: ['failed', 'passed'] as const, flush: true },
      { states: ['passed', 'failed'] as const, flush: false },
      { states: ['passed', 'failed'] as const, flush: true },
    ])('should stay failed for $states (separate flushes: $flush)', async ({ states, flush }) => {
      const testManager = await startWithIndex();
      await run(testManager, [...states], flush);

      expect(lastValue(mockComponentTestStatusStore)).toBe('status-value:error');
      expect(lastValue(mockA11yStatusStore)).toBe('status-value:error');
      expect(mockStore.send).toHaveBeenCalledWith({
        type: 'TEST_RUN_COMPLETED',
        payload: expect.objectContaining({
          componentTestStatuses: [
            expect.objectContaining({ storyId: 'story--one', value: 'status-value:error' }),
          ],
          a11yStatuses: [
            expect.objectContaining({ storyId: 'story--one', value: 'status-value:error' }),
          ],
          a11yReports: { 'story--one': [{ id: 'failed' }] },
          reports: { 'story--one': [{ type: 'a11y', status: 'failed', result: { id: 'failed' } }] },
        }),
      });
    });

    it('should take the accessibility status from the worst report of a story', async () => {
      const testManager = await startWithIndex();
      await testManager.runTestsWithState({
        triggeredBy: 'global',
        callback: async () => {
          testManager.onTestCaseResult({
            ...result('passed'),
            reports: [
              { type: 'a11y', status: 'passed', result: {} },
              { type: 'a11y', status: 'failed', result: {} },
              { type: 'a11y', status: 'warning', result: {} },
            ],
          });
          testManager.onTestRunEnd({ totalTestCount: 1, unhandledErrors: [] });
        },
      });

      expect(lastValue(mockA11yStatusStore)).toBe('status-value:error');
    });

    it('should keep the worst reports of each type', async () => {
      const testManager = await startWithIndex();
      const report = (type: string, status: Report['status'], project: string): Report => ({
        type,
        status,
        result: { project },
      });
      await testManager.runTestsWithState({
        triggeredBy: 'global',
        callback: async () => {
          for (const reports of [
            [report('a11y', 'failed', 'light'), report('custom', 'passed', 'light')],
            [report('a11y', 'passed', 'dark'), report('custom', 'warning', 'dark')],
          ]) {
            testManager.onTestCaseResult({ ...result('passed'), reports });
          }
          testManager.onTestRunEnd({ totalTestCount: 2, unhandledErrors: [] });
        },
      });

      expect(mockStore.send).toHaveBeenCalledWith({
        type: 'TEST_RUN_COMPLETED',
        payload: expect.objectContaining({
          a11yReports: { 'story--one': [{ project: 'light' }] },
          reports: {
            'story--one': [report('a11y', 'failed', 'light'), report('custom', 'warning', 'dark')],
          },
        }),
      });
    });

    it.each([
      {
        messages: ['light error', 'dark error', 'light error'],
        description: 'light error\n\ndark error',
      },
      {
        messages: ['Expected 2 but got 3', 'Expected 2'],
        description: 'Expected 2 but got 3\n\nExpected 2',
      },
      { messages: ['', 'error'], description: 'error' },
      { messages: ['error', ''], description: 'error' },
    ])(
      'should report each different error once for $messages',
      async ({ messages, description }) => {
        const testManager = await startWithIndex();
        await testManager.runTestsWithState({
          triggeredBy: 'global',
          callback: async () => {
            for (const message of messages) {
              testManager.onTestCaseResult({
                storyId: 'story--one',
                testResult: { state: 'failed', errors: [{ message }] } as unknown as TestResult,
              });
            }
            testManager.onTestRunEnd({ totalTestCount: messages.length, unhandledErrors: [] });
          },
        });

        expect(mockStore.send).toHaveBeenCalledWith({
          type: 'TEST_RUN_COMPLETED',
          payload: expect.objectContaining({
            componentTestStatuses: [expect.objectContaining({ description })],
          }),
        });
      }
    );

    it('should pass again in the next run', async () => {
      const testManager = await startWithIndex();
      await run(testManager, ['failed', 'passed']);
      await run(testManager, ['passed', 'passed']);

      expect(lastValue(mockComponentTestStatusStore)).toBe('status-value:success');
      expect(lastValue(mockA11yStatusStore)).toBe('status-value:success');
    });

    it.each([
      { trigger: 'manual', cancelFails: false },
      { trigger: 'watch', cancelFails: false },
      { trigger: 'manual', cancelFails: true },
      { trigger: 'watch', cancelFails: true },
    ])(
      'should not keep the failure of a run that a $trigger run cancels (cancel fails: $cancelFails)',
      async ({ trigger, cancelFails }) => {
        vitest.globTestSpecifications.mockImplementation(() => tests);
        vitest.projects = [
          { config: { env: {}, setupFiles: [] }, matchesTestGlob: vi.fn(() => false) },
        ];
        const testManager = await startWithIndex();
        const start = () =>
          testManager.handleTriggerRunEvent({
            type: 'TRIGGER_RUN',
            payload: { triggeredBy: 'global' },
          });

        let stopFirstRun!: () => void;
        vitest.runTestSpecifications
          .mockImplementationOnce(() => new Promise<void>((resolve) => (stopFirstRun = resolve)))
          .mockImplementationOnce(async () => {
            testManager.onTestCaseResult(result('passed'));
            testManager.onTestRunEnd({ totalTestCount: 1, unhandledErrors: [] });
          });

        const firstRun = start();
        await vi.waitFor(() => expect(vitest.runTestSpecifications).toHaveBeenCalledOnce());
        const endFirstRun = async () => {
          // Vitest still reports the tests that were running when it was asked to stop
          testManager.onTestCaseResult(result('failed'));
          testManager.onTestCaseResult(result('failed'));
          stopFirstRun();
        };
        if (cancelFails) {
          vitest.cancelCurrentRun.mockRejectedValueOnce(new Error('cancel failed'));
          vitest.waitForTestRunEnd.mockImplementationOnce(endFirstRun);
        } else {
          vitest.cancelCurrentRun.mockImplementationOnce(endFirstRun);
        }

        if (trigger === 'watch') {
          mockStore.setState((s) => ({ ...s, watching: true }));
          vi.spyOn(testManager.vitestManager as any, 'getTestDependencies').mockResolvedValue(
            new Set()
          );
          await testManager.vitestManager.runAffectedTestsAfterChange(tests[0].moduleId, 'change');
        } else {
          await start();
        }
        await firstRun;

        expect(vitest.runTestSpecifications).toHaveBeenCalledTimes(2);
        expect(lastValue(mockComponentTestStatusStore)).toBe('status-value:success');
        expect(lastValue(mockA11yStatusStore)).toBe('status-value:success');
        expect(mockStore.getState().currentRun.componentTestCount).toEqual({
          success: 1,
          error: 0,
        });
        expect(mockStore.send).toHaveBeenCalledWith({
          type: 'TEST_RUN_COMPLETED',
          payload: expect.objectContaining({
            a11yReports: { 'story--one': [{ id: 'passed' }] },
          }),
        });
      }
    );
  });

  it('should name the story file of every story that ran on TEST_RUN_COMPLETED', async () => {
    const testManager = await startWithIndex();
    const testResult = { state: 'passed', errors: [] } as unknown as TestResult;

    await testManager.runTestsWithState({
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestCaseResult({ storyId: 'story--one', testResult });
        testManager.onTestCaseResult({ storyId: 'another--one', testResult });
        testManager.onTestCaseResult({ storyId: 'deleted--story', testResult });
        testManager.onTestRunEnd({ totalTestCount: 3, unhandledErrors: [] });
      },
    });

    expect(mockStore.send).toHaveBeenCalledWith({
      type: 'TEST_RUN_COMPLETED',
      payload: expect.objectContaining({
        importPaths: { 'story--one': 'path/to/file', 'another--one': 'path/to/another/file' },
      }),
    });
    expect(mockStore.getState().currentRun).not.toHaveProperty('importPaths');
  });

  it('should persist all reports on TEST_RUN_COMPLETED without writing them into currentRun', async () => {
    const testManager = await startWithIndex();
    const passedResult = {
      state: 'passed',
      errors: [],
    } as unknown as TestResult;

    await testManager.runTestsWithState({
      storyIds: ['story--one'],
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestCaseResult({
          storyId: 'story--one',
          testResult: passedResult,
          reports: [
            {
              type: 'a11y',
              status: 'passed',
              result: { id: 'a11y-report' },
            } as Report,
            {
              type: 'custom',
              status: 'passed',
              result: { id: 'custom-report' },
            } as Report,
          ],
        });
        testManager.onTestRunEnd({
          totalTestCount: 1,
          unhandledErrors: [],
        });
      },
    });

    const completed = vi
      .mocked(mockStore.send)
      .mock.calls.find(([event]) => event.type === 'TEST_RUN_COMPLETED');
    expect(completed?.[0]).toEqual(
      expect.objectContaining({
        type: 'TEST_RUN_COMPLETED',
        payload: expect.objectContaining({
          reports: {
            'story--one': [
              { type: 'a11y', status: 'passed', result: { id: 'a11y-report' } },
              { type: 'custom', status: 'passed', result: { id: 'custom-report' } },
            ],
          },
        }),
      })
    );
    expect(mockStore.getState().currentRun.reports).toEqual({});
  });

  it('leaves the passing and inapplicable axe rules out of the run results', async () => {
    const testManager = await startWithIndex();
    const axeResult = {
      violations: [{ id: 'color-contrast' }],
      incomplete: [{ id: 'aria-valid-attr' }],
      passes: [{ id: 'button-name' }],
      inapplicable: [{ id: 'video-caption' }],
      url: 'http://localhost/iframe.html',
    };

    await testManager.runTestsWithState({
      storyIds: ['story--one'],
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestCaseResult({
          storyId: 'story--one',
          testResult: { state: 'passed', errors: [] } as unknown as TestResult,
          reports: [
            { type: 'a11y', status: 'failed', result: axeResult } as Report,
            { type: 'custom', status: 'passed', result: { passes: [1] } } as Report,
            { type: 'a11y', status: 'failed', result: undefined } as Report,
          ],
        });
        testManager.onTestRunEnd({ totalTestCount: 1, unhandledErrors: [] });
      },
    });

    const trimmed = {
      violations: [{ id: 'color-contrast' }],
      incomplete: [{ id: 'aria-valid-attr' }],
      url: 'http://localhost/iframe.html',
    };
    const completed = vi
      .mocked(mockStore.send)
      .mock.calls.find(([event]) => event.type === 'TEST_RUN_COMPLETED');
    expect(completed?.[0]).toEqual(
      expect.objectContaining({
        payload: expect.objectContaining({
          a11yReports: { 'story--one': [trimmed, undefined] },
          reports: {
            'story--one': [
              { type: 'a11y', status: 'failed', result: trimmed },
              { type: 'custom', status: 'passed', result: { passes: [1] } },
              { type: 'a11y', status: 'failed', result: undefined },
            ],
          },
        }),
      })
    );
  });

  it('keeps per-flush synced state bounded and materializes full results at run end', async () => {
    const testManager = await startWithIndex();
    const passedResult = {
      state: 'passed',
      errors: [],
    } as unknown as TestResult;

    await testManager.runTestsWithState({
      storyIds: ['story--one', 'story--two'],
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestCaseResult({
          storyId: 'story--one',
          testResult: passedResult,
          reports: [{ type: 'a11y', status: 'passed', result: { id: 'a11y-1' } } as Report],
        });
        testManager.throttledFlushTestCaseResults.flush();

        expect(mockStore.getState().currentRun.componentTestStatuses).toHaveLength(0);
        expect(mockStore.getState().currentRun.a11yStatuses).toHaveLength(0);
        expect(mockStore.getState().currentRun.reports).toEqual({});
        expect(mockStore.getState().currentRun.a11yReports).toEqual({});
        expect(mockStore.getState().currentRun.componentTestCount.success).toBe(1);

        testManager.onTestCaseResult({
          storyId: 'story--two',
          testResult: passedResult,
        });
        testManager.throttledFlushTestCaseResults.flush();

        expect(mockStore.getState().currentRun.componentTestStatuses).toHaveLength(0);
        expect(mockStore.getState().currentRun.componentTestCount.success).toBe(2);

        testManager.onTestRunEnd({ totalTestCount: 2, unhandledErrors: [] });
      },
    });

    const { currentRun } = mockStore.getState();
    expect(currentRun.componentTestStatuses).toHaveLength(0);
    expect(currentRun.a11yStatuses).toHaveLength(0);
    expect(currentRun.reports).toEqual({});
    expect(currentRun.a11yReports).toEqual({});

    const completed = vi
      .mocked(mockStore.send)
      .mock.calls.find(([event]) => event.type === 'TEST_RUN_COMPLETED');
    expect(completed?.[0]).toEqual(
      expect.objectContaining({
        type: 'TEST_RUN_COMPLETED',
        payload: expect.objectContaining({
          componentTestStatuses: [
            expect.objectContaining({ storyId: 'story--one' }),
            expect.objectContaining({ storyId: 'story--two' }),
          ],
          a11yStatuses: [expect.objectContaining({ storyId: 'story--one' })],
          reports: { 'story--one': [expect.objectContaining({ type: 'a11y' })] },
          a11yReports: { 'story--one': [{ id: 'a11y-1' }] },
        }),
      })
    );
  });

  it('should describe failures with the source-mapped frames rather than the raw browser stack', async () => {
    const testManager = await startWithIndex();
    const failedResult = {
      state: 'failed',
      errors: [
        {
          message:
            '\n\x1B[34mClick to debug the error directly in Storybook: http://localhost:6006/?path=/story/story--one\x1B[39m\n\nexpect(element).toBeInTheDocument()',
          stack:
            'Error: expect(element).toBeInTheDocument()\n    at Proxy.expectWrapper (http://localhost:6006/deps/storybook_test.js?v=8c5dc1d5:13691:16)',
          stacks: [
            {
              method: 'toBeInTheDocument',
              file: '/project/src/stories/Page.stories.ts',
              line: 30,
              column: 60,
            },
          ],
        },
      ],
    } as unknown as TestResult;

    await testManager.runTestsWithState({
      storyIds: ['story--one'],
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestCaseResult({ storyId: 'story--one', testResult: failedResult });
        testManager.onTestRunEnd({ totalTestCount: 1, unhandledErrors: [] });
      },
    });

    expect(mockComponentTestStatusStore.set).toHaveBeenCalledWith([
      expect.objectContaining({
        storyId: 'story--one',
        description:
          'expect(element).toBeInTheDocument()\n    at toBeInTheDocument (/project/src/stories/Page.stories.ts:30:60)',
      }),
    ]);
  });

  it('runs the story files Vitest matches for file filters, without a test name pattern', async () => {
    vitest.globTestSpecifications.mockImplementation((filters?: string[]) =>
      filters ? tests.slice(0, 1) : tests
    );
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { fileFilters: ['to/file'], triggeredBy: 'global' },
    });

    expect(vitest.globTestSpecifications).toHaveBeenLastCalledWith(['to/file']);
    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests.slice(0, 1), true);
    expect(setTestNamePattern.mock.calls.map(([pattern]) => pattern)).not.toContainEqual(
      expect.any(RegExp)
    );
    expect(mockStore.getState().currentRun).toMatchObject({
      storyIds: ['story--one', 'story--two'],
      matchedFileCount: 1,
    });
    expect(mockComponentTestStatusStore.unset).toHaveBeenLastCalledWith([
      'story--one',
      'story--two',
    ]);
    expect(mockComponentTestStatusStore.unset).not.toHaveBeenCalledWith(undefined);
  });

  it('selects by test name only the requested stories inside the story files that match', async () => {
    vitest.globTestSpecifications.mockImplementation((filters?: string[]) =>
      filters ? tests.slice(0, 1) : tests
    );
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        fileFilters: ['to/file'],
        storyIds: ['story--one', 'another--two'],
        triggeredBy: 'global',
      },
    });

    expect(setTestNamePattern).toHaveBeenCalledWith(new RegExp('^One$'));
    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests.slice(0, 1), true);
    expect(mockStore.getState().currentRun.storyIds).toEqual(['story--one']);
  });

  it('runs exactly the given story files, without a test name pattern', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { storyFiles: ['path/to/another/file'], triggeredBy: 'global' },
    });

    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests.slice(1), true);
    expect(setTestNamePattern.mock.calls.map(([pattern]) => pattern)).not.toContainEqual(
      expect.any(RegExp)
    );
    expect(mockStore.getState().currentRun).toMatchObject({
      storyIds: ['another--one', 'another--two'],
      matchedFileCount: undefined,
    });
  });

  it('runs the given story files among the ones the file filters match, and counts the matched ones', async () => {
    vitest.globTestSpecifications.mockImplementation((filters?: string[]) =>
      filters ? tests : []
    );
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        fileFilters: ['file'],
        storyFiles: ['path/to/another/file'],
        triggeredBy: 'global',
      },
    });

    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests.slice(1), true);
    expect(mockStore.getState().currentRun).toMatchObject({
      storyIds: ['another--one', 'another--two'],
      matchedFileCount: 2,
    });
  });

  it('should filter tests', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        storyIds: ['story--one'],
        triggeredBy: 'global',
      },
    });
    expect(setTestNamePattern).toHaveBeenCalledWith(new RegExp(`^One$`));
    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests.slice(0, 1), true);
  });

  it('should trigger a single story render test', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        storyIds: ['another--one'],
        triggeredBy: 'global',
      },
    });
    // regex should be exact match of the story name
    expect(setTestNamePattern).toHaveBeenCalledWith(new RegExp(`^One$`));
  });

  it.each([
    ['4.1.6', ' '],
    ['5.0.0', ' > '],
  ])('should trigger a single story test with Vitest %s', async (version, separator) => {
    mockVitestVersion.value = version;
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        storyIds: ['parent--story:test'],
        triggeredBy: 'global',
      },
    });
    // regex should be Parent Story Name + Test Name
    expect(setTestNamePattern).toHaveBeenCalledWith(
      new RegExp(`^Parent story${DOUBLE_SPACES}${separator}Test name$`)
    );
  });

  it('should trigger all tests of a story', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        storyIds: ['parent--story'],
        triggeredBy: 'global',
      },
    });
    expect(setTestNamePattern).toHaveBeenCalledWith(new RegExp(`^Parent story${DOUBLE_SPACES}`));
  });

  it('should trigger only selected stories in the same file', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        storyIds: ['story--one', 'story--two'],
        triggeredBy: 'global',
      },
    });

    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests.slice(0, 1), true);

    const regex = setTestNamePattern.mock.calls.find(([arg]) => arg instanceof RegExp)?.[0] as
      | RegExp
      | undefined;

    expect(regex).toBeDefined();
    expect(regex?.test('One')).toBe(true);
    expect(regex?.test('Two')).toBe(true);
    expect(regex?.test('Parent story  Test name')).toBe(false);
  });

  it('should trigger only selected stories across multiple files', async () => {
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        storyIds: ['story--one', 'another--two'],
        triggeredBy: 'global',
      },
    });

    expect(vitest.runTestSpecifications).toHaveBeenCalledWith(tests, true);

    const regex = setTestNamePattern.mock.calls.find(([arg]) => arg instanceof RegExp)?.[0] as
      | RegExp
      | undefined;

    expect(regex).toBeDefined();
    expect(regex?.test('One')).toBe(true);
    expect(regex?.test('Two B')).toBe(true);
    expect(regex?.test('Two')).toBe(false);
  });

  it('should ignore non-requested same-name story results after run', async () => {
    const testManager = await startWithIndex();
    const passedResult = {
      state: 'passed',
      errors: [],
    } as unknown as TestResult;

    await testManager.runTestsWithState({
      storyIds: ['story--one', 'another--two'],
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestCaseResult({
          storyId: 'story--one',
          testResult: passedResult,
        });
        testManager.onTestCaseResult({
          storyId: 'another--one',
          testResult: passedResult,
        });
        testManager.onTestRunEnd({
          totalTestCount: 2,
          unhandledErrors: [],
        });
      },
    });

    expect(mockComponentTestStatusStore.set).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ storyId: 'story--one' })])
    );
    expect(mockComponentTestStatusStore.set).not.toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ storyId: 'another--one' })])
    );
    expect(mockStore.getState().currentRun.totalTestCount).toBe(1);
  });

  it('should keep child test results when parent story is requested', async () => {
    const testManager = await startWithIndex();
    const passedResult = {
      state: 'passed',
      errors: [],
    } as unknown as TestResult;

    await testManager.runTestsWithState({
      storyIds: ['parent--story'],
      triggeredBy: 'global',
      callback: async () => {
        testManager.onTestCaseResult({
          storyId: 'parent--story:test',
          testResult: passedResult,
        });
        testManager.onTestRunEnd({
          totalTestCount: 1,
          unhandledErrors: [],
        });
      },
    });

    expect(mockComponentTestStatusStore.set).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ storyId: 'parent--story:test' })])
    );
    expect(mockStore.getState().currentRun.totalTestCount).toBe(1);
  });

  it('should pass the coverage reporter to Vitest as an absolute path', async () => {
    await TestManager.start(options);

    expect(createVitest).toHaveBeenCalledWith(
      'test',
      expect.objectContaining({
        coverage: expect.objectContaining({
          reporter: expect.arrayContaining([
            [
              expect.toSatisfy(
                (id: string) => path.isAbsolute(id) && /coverage-reporter\.[jt]s$/.test(id)
              ),
              { getTestManager: expect.any(Function) },
            ],
          ]),
        }),
      })
    );
  });

  it('should enable coverage without restarting Vitest before a test run', async () => {
    const testManager = await startWithIndex();
    expect(createVitest).toHaveBeenCalledTimes(1);
    expect(createVitest).toHaveBeenCalledWith(
      Tag.TEST,
      expect.objectContaining({
        coverage: expect.objectContaining({
          enabled: false,
          clean: true,
          cleanOnRerun: false,
          reportsDirectory: expect.any(String),
        }),
      })
    );
    createVitest.mockClear();

    mockStore.setState((s) => ({
      ...s,
      config: { coverage: true, a11y: false },
    }));

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        triggeredBy: 'global',
      },
    });

    expect(createVitest).not.toHaveBeenCalled();
    expect(vitest.close).not.toHaveBeenCalled();
    expect(vitest.enableCoverage).toHaveBeenCalledTimes(1);
    expect(vitest.enableCoverage.mock.invocationCallOrder[0]).toBeGreaterThan(
      vitest.cancelCurrentRun.mock.invocationCallOrder[0]
    );
    expect(vitest.runTestSpecifications).toHaveBeenCalledTimes(1);

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        triggeredBy: 'global',
      },
    });

    expect(vitest.enableCoverage).toHaveBeenCalledTimes(1);
  });

  it.each([
    { version: '4.1.6', cleanOnRerun: false, cleanup: ['clean'] },
    { version: '5.0.5', cleanOnRerun: true, cleanup: [] },
  ])(
    'runs overlapping coverage triggers one at a time on Vitest $version',
    async ({ version, cleanOnRerun, cleanup }) => {
      mockVitestVersion.value = version;
      const store = new experimental_MockUniversalStore<StoreState, StoreEvent>(storeOptions);
      store.setState((s) => ({ ...s, config: { coverage: true, a11y: false } }));
      const onBusyChange = vi.fn();
      const testManager = await TestManager.start({ ...options, store, onBusyChange });
      testManager.storyIndex = mockIndex;
      expect(createVitest).toHaveBeenCalledWith(
        Tag.TEST,
        expect.objectContaining({ coverage: expect.objectContaining({ cleanOnRerun }) })
      );

      const events: string[] = [];
      const runs: PromiseWithResolvers<void>[] = [];
      cleanCoverage.mockImplementation(async () => {
        await new Promise<void>((resolve) => setImmediate(resolve));
        events.push('clean');
      });
      vitest.runTestSpecifications.mockImplementation(async () => {
        const id = runs.push(Promise.withResolvers<void>());
        events.push(`start ${id}`);
        await runs[id - 1].promise;
        events.push(`end ${id}`);
      });

      store.send({ type: 'TRIGGER_RUN', payload: { triggeredBy: 'global' } });
      store.send({ type: 'TRIGGER_RUN', payload: { triggeredBy: 'run-all' } });
      store.send({ type: 'TRIGGER_RUN', payload: { triggeredBy: 'run-all' } });

      for (const id of [1, 2, 3]) {
        await vi.waitFor(() => expect(events.at(-1)).toBe(`start ${id}`));
        await new Promise<void>((resolve) => setImmediate(resolve));
        runs[id - 1].resolve();
      }
      await vi.waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false));

      expect(events).toEqual([
        ...cleanup,
        'start 1',
        'end 1',
        ...cleanup,
        'start 2',
        'end 2',
        ...cleanup,
        'start 3',
        'end 3',
      ]);
      expect(vitest.cancelCurrentRun).toHaveBeenCalledTimes(3);
    }
  );

  it('starts the next run when the run it cancels rejects', async () => {
    const provider = createProviderStore();
    const testManager = await TestManager.start({ ...options, testProviderStore: provider });
    testManager.storyIndex = mockIndex;
    const firstRun = Promise.withResolvers<void>();
    vitest.runTestSpecifications.mockReturnValueOnce(firstRun.promise);

    const first = testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { triggeredBy: 'global' },
    });
    await vi.waitFor(() => expect(vitest.runTestSpecifications).toHaveBeenCalledOnce());

    // Vitest's own cancelCurrentRun also waits for the active run, and rejects when that run does
    vitest.cancelCurrentRun.mockReturnValueOnce(firstRun.promise);
    const second = testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { triggeredBy: 'run-all' },
    });
    await vi.waitFor(() => expect(vitest.cancelCurrentRun).toHaveBeenCalledTimes(2));
    firstRun.reject(new Error('previous run failed'));
    await Promise.all([first, second]);

    const fatalErrors = vi
      .mocked(mockStore.send)
      .mock.calls.filter(([event]) => event.type === 'FATAL_ERROR');
    expect(fatalErrors).toEqual([
      [
        expect.objectContaining({
          payload: expect.objectContaining({
            message: 'Failed to run tests',
            error: expect.objectContaining({ message: 'previous run failed' }),
          }),
        }),
      ],
    ]);
    expect(vitest.runTestSpecifications).toHaveBeenCalledTimes(2);
    expect(provider.getState()).toBe('test-provider-state:succeeded');
  });

  it('should disable coverage without restarting Vitest when coverage is turned off', async () => {
    const testManager = await startWithIndex();
    mockStore.setState((s) => ({
      ...s,
      config: { coverage: true, a11y: false },
    }));
    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { triggeredBy: 'global' },
    });
    createVitest.mockClear();

    mockStore.setState((s) => ({
      ...s,
      config: { coverage: false, a11y: false },
    }));
    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { triggeredBy: 'global' },
    });

    expect(createVitest).not.toHaveBeenCalled();
    expect(vitest.disableCoverage).toHaveBeenCalledTimes(1);
  });

  it('should clean coverage on Vitest 4 when a full run follows a focused run', async () => {
    const testManager = await startWithIndex();
    mockStore.setState((s) => ({ ...s, config: { coverage: true, a11y: false } }));
    const run = (storyIds?: string[]) =>
      testManager.handleTriggerRunEvent({
        type: 'TRIGGER_RUN',
        payload: { triggeredBy: 'global', storyIds },
      });

    await run();
    await run(['story--one']);
    expect(cleanCoverage).toHaveBeenCalledTimes(1);

    await run();
    expect(cleanCoverage).toHaveBeenCalledTimes(2);
    expect(cleanCoverage.mock.invocationCallOrder[1]).toBeLessThan(
      vitest.runTestSpecifications.mock.invocationCallOrder[2]
    );
  });

  it('should start Vitest without coverage in watch mode', async () => {
    mockStore.setState((s) => ({
      ...s,
      watching: true,
      config: { coverage: true, a11y: false },
    }));
    await TestManager.start(options);

    expect(createVitest).toHaveBeenCalledWith(
      Tag.TEST,
      expect.objectContaining({ coverage: expect.objectContaining({ enabled: false }) })
    );
  });

  it('should restart without coverage and enable it for the next full run', async () => {
    const testManager = await startWithIndex();
    mockStore.setState((s) => ({ ...s, config: { coverage: true, a11y: false } }));
    const event = { type: 'TRIGGER_RUN', payload: { triggeredBy: 'global' } } as const;
    await testManager.handleTriggerRunEvent(event);

    await testManager.vitestManager.restartVitest();
    expect(createVitest).toHaveBeenCalledTimes(2);
    expect(createVitest).toHaveBeenLastCalledWith(
      Tag.TEST,
      expect.objectContaining({ coverage: expect.objectContaining({ enabled: false }) })
    );

    await testManager.handleTriggerRunEvent(event);
    expect(vitest.enableCoverage).toHaveBeenCalledTimes(2);
  });

  it('should run watch-mode tests without coverage after a coverage run', async () => {
    vitest.projects = [
      { config: { env: {}, setupFiles: [] }, matchesTestGlob: vi.fn(() => false) },
    ];
    vitest.globTestSpecifications.mockImplementation(() => tests);
    const testManager = await startWithIndex();
    mockStore.setState((s) => ({ ...s, config: { coverage: true, a11y: false } }));
    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { triggeredBy: 'global' },
    });
    expect(vitest.disableCoverage).not.toHaveBeenCalled();

    mockStore.setState((s) => ({ ...s, watching: true }));
    vi.spyOn(testManager.vitestManager as any, 'getTestDependencies').mockResolvedValue(new Set());
    await testManager.vitestManager.runAffectedTestsAfterChange(tests[0].moduleId, 'change');

    expect(vitest.disableCoverage).toHaveBeenCalledOnce();
    expect(vitest.disableCoverage.mock.invocationCallOrder[0]).toBeLessThan(
      vitest.runTestSpecifications.mock.invocationCallOrder[1]
    );
  });

  it('should not restart with coverage enabled Vitest before a focused test run', async () => {
    const testManager = await startWithIndex();
    expect(createVitest).toHaveBeenCalledTimes(1);
    createVitest.mockClear();

    mockStore.setState((s) => ({
      ...s,
      config: { coverage: true, a11y: false },
    }));

    await testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: {
        storyIds: ['story--one'],
        triggeredBy: 'global',
      },
    });

    expect(createVitest).not.toHaveBeenCalled();
    expect(vitest.enableCoverage).not.toHaveBeenCalled();
  });

  it.each([{ fileFilters: ['to/file'] }, { storyFiles: ['path/to/file'] }])(
    'should not enable coverage for a run of story files: %o',
    async (selection) => {
      const testManager = await startWithIndex();
      mockStore.setState((s) => ({
        ...s,
        config: { coverage: true, a11y: false },
      }));

      await testManager.handleTriggerRunEvent({
        type: 'TRIGGER_RUN',
        payload: { ...selection, triggeredBy: 'global' },
      });

      expect(vitest.enableCoverage).not.toHaveBeenCalled();
    }
  );

  describe('busy state reporting', () => {
    it('should stay busy across overlapping watch and triggered runs until the last run finishes', async () => {
      const busyChanges: boolean[] = [];
      const testManager = await TestManager.start({
        ...options,
        onBusyChange: (busy) => busyChanges.push(busy),
      });
      testManager.storyIndex = mockIndex;

      let finishFirst!: () => void;
      let finishSecond!: () => void;
      const firstRun = testManager.runTestsWithState({
        triggeredBy: 'watch',
        callback: () =>
          new Promise<void>((resolve) => {
            finishFirst = resolve;
          }),
      });
      const secondRun = testManager.runTestsWithState({
        triggeredBy: 'global',
        callback: () =>
          new Promise<void>((resolve) => {
            finishSecond = resolve;
          }),
      });

      expect(busyChanges).toEqual([true]);

      finishFirst();
      await firstRun;
      expect(busyChanges).toEqual([true]);

      finishSecond();
      await secondRun;
      expect(busyChanges).toEqual([true, false]);
    });

    it('should stay busy while a cancellation or Vitest restart is in progress', async () => {
      const busyChanges: boolean[] = [];
      const testManager = await TestManager.start({
        ...options,
        onBusyChange: (busy) => busyChanges.push(busy),
      });
      testManager.storyIndex = mockIndex;

      let finishCancel!: () => void;
      vitest.cancelCurrentRun.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishCancel = resolve;
          })
      );

      const cancelPromise = testManager.handleCancelEvent();
      expect(busyChanges).toEqual([true]);
      finishCancel();
      await cancelPromise;
      expect(busyChanges).toEqual([true, false]);

      busyChanges.length = 0;
      let finishClose!: () => void;
      vitest.close.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishClose = resolve;
          })
      );

      const restartPromise = testManager.vitestManager.restartVitest();
      expect(busyChanges).toEqual([true]);
      await vi.waitFor(() => expect(vitest.close).toHaveBeenCalledTimes(1));
      finishClose();
      await restartPromise;
      expect(busyChanges).toEqual([true, false]);
    });

    it('should stay busy while runAffectedTestsAfterChange resolves affected dependencies', async () => {
      const busyChanges: boolean[] = [];
      vitest.projects = [
        { config: { env: {}, setupFiles: [] }, matchesTestGlob: vi.fn(() => false) },
      ];
      const testManager = await TestManager.start({
        ...options,
        onBusyChange: (busy) => busyChanges.push(busy),
      });
      testManager.storyIndex = mockIndex;
      mockStore.setState((s) => ({ ...s, watching: true }));

      let resolveSpecs!: (value: unknown[]) => void;
      vitest.globTestSpecifications.mockReturnValueOnce(
        new Promise<unknown[]>((resolve) => {
          resolveSpecs = resolve;
        })
      );

      const watchPromise = testManager.vitestManager.runAffectedTestsAfterChange(
        'src/Button.tsx',
        'change'
      );
      expect(busyChanges).toEqual([true]);

      resolveSpecs([]);
      await watchPromise;
      expect(busyChanges).toEqual([true, false]);
    });
  });

  it('should close Vitest after a pending restart, also when cancelling the active run fails', async () => {
    const testManager = await startWithIndex();
    let finishRestart!: () => void;
    vitest.close.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRestart = resolve;
        })
    );
    const restartPromise = testManager.vitestManager.restartVitest();
    await vi.waitFor(() => expect(vitest.close).toHaveBeenCalledTimes(1));

    vitest.cancelCurrentRun.mockRejectedValueOnce(new Error('cancel failed'));
    const closePromise = testManager.vitestManager.close();
    await Promise.resolve();
    expect(vitest.cancelCurrentRun).not.toHaveBeenCalled();

    finishRestart();
    await restartPromise;
    await closePromise;
    expect(vitest.cancelCurrentRun).toHaveBeenCalledWith('keyboard-input');
    expect(vitest.close).toHaveBeenCalledTimes(2);
  });

  it('restart drains the running test before closing rather than cancelling it', async () => {
    const testManager = await startWithIndex();
    const testRun = Promise.withResolvers<void>();
    vitest.runTestSpecifications.mockReturnValueOnce(testRun.promise);
    vitest.globTestSpecifications.mockResolvedValue(tests);

    const runPromise = testManager.handleTriggerRunEvent({
      type: 'TRIGGER_RUN',
      payload: { triggeredBy: 'global' },
    });
    await vi.waitFor(() => expect(vitest.runTestSpecifications).toHaveBeenCalledOnce());

    const restartPromise = testManager.vitestManager.restartVitest();
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(vitest.close).not.toHaveBeenCalled();
    expect(vitest.cancelCurrentRun).toHaveBeenCalledOnce();

    testRun.resolve();
    await Promise.all([runPromise, restartPromise]);
    expect(vitest.close).toHaveBeenCalledOnce();
  });
});
