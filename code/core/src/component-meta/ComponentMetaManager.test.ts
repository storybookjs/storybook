import {
  type FSWatcher,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  utimesSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { once } from 'storybook/internal/node-logger';

import { join, normalize } from 'pathe';

import { ComponentMetaManager, watchingIsCheap } from './ComponentMetaManager.ts';
import type { ComponentMetaProjectBase, FileChange, ProjectCommandLine } from './types.ts';

const isWindows = process.platform === 'win32';

const createProject = (trackedFile: string) =>
  ({
    getCommandLine: () => ({ fileNames: [trackedFile] }),
    hasSourceFile: (fileName: string) => fileName === trackedFile,
    ensureFiles: vi.fn(),
    onFilesChanged: vi.fn<(changes: FileChange[]) => void>(),
    getSourceFilePaths: vi.fn(() => []),
    dispose: vi.fn(),
  }) satisfies ComponentMetaProjectBase;

/**
 * Exercises the real `fs.watch` of the host platform: each test records the raw events the OS
 * reports for a newly written file next to what the manager makes of them.
 */
describe('ComponentMetaManager file watching', () => {
  let root: string;
  let newFile: string;
  let project: ReturnType<typeof createProject>;
  let manager: ComponentMetaManager<ReturnType<typeof createProject>>;
  let rawWatcher: FSWatcher;
  let rawEvents: { eventType: string; filename: string | null }[];

  beforeEach(() => {
    // This uses real FS tests because we're testing the OS's actual file watching behavior.
    // Using mocks would defeat the purpose of the test.
    root = mkdtempSync(join(tmpdir(), 'component-meta-watch-'));
    const trackedFile = join(root, 'src', 'Button.ts');
    newFile = join(root, 'src', 'Card.ts');
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'tsconfig.json'), '{}');
    writeFileSync(trackedFile, 'export const Button = 1;');

    project = createProject(trackedFile);
    manager = new ComponentMetaManager(
      { sys: { fileExists: existsSync, directoryExists: existsSync } },
      {
        parseCommandLine: () => project.getCommandLine(),
        createConfiguredProject: () => project,
        createInferredProject: () => createProject(trackedFile),
      }
    );
    manager.startWatching({ always: true });
    manager.getProjectForFile(trackedFile);

    rawEvents = [];
    rawWatcher = watch(root, { recursive: true }, (eventType, filename) => {
      rawEvents.push({ eventType, filename });
    });
  });

  afterEach(() => {
    rawWatcher.close();
    manager.dispose();
    rmSync(root, { recursive: true, force: true });
  });

  const expectCreatedReported = () =>
    vi.waitFor(
      () =>
        expect(project.onFilesChanged).toHaveBeenCalledWith([
          { filePath: newFile, type: 'created' },
        ]),
      { timeout: 5000 }
    );

  it.runIf(isWindows)(
    'reports a new file as created although Windows follows its rename with a change',
    async () => {
      writeFileSync(newFile, 'export const Card = 1;');

      await expectCreatedReported();
      await vi.waitFor(() => {
        // Windows reports `src\Card.ts`.
        const cardEvents = rawEvents
          .filter(({ filename }) => filename && normalize(filename) === 'src/Card.ts')
          .map(({ eventType }) => eventType);
        expect(cardEvents).toEqual(expect.arrayContaining(['rename', 'change']));
      });
    }
  );

  it.skipIf(isWindows)('reports a new file as created from its rename event', async () => {
    writeFileSync(newFile, 'export const Card = 1;');

    await expectCreatedReported();
    // macOS and Linux on Node 24 and older report a lone `rename`. Linux on Node 26 follows it
    // with a `change`, like Windows does.
    const cardEvents = rawEvents
      .filter(({ filename }) => filename === 'src/Card.ts')
      .map(({ eventType }) => eventType);
    expect(cardEvents).toContain('rename');
  });
});

// With 'auto', a program holds only what the stories reach, so a folder the tsconfig includes can be
// outside the program until a story there is created.
describe('ComponentMetaManager watching what a tsconfig includes', () => {
  let root: string;
  let manager: ComponentMetaManager<ReturnType<typeof createProject>> | undefined;

  afterEach(() => {
    manager?.dispose();
    rmSync(root, { recursive: true, force: true });
  });

  it('reports a file created in an included folder outside the tsconfig directory that the program does not reach', async () => {
    root = mkdtempSync(join(tmpdir(), 'component-meta-include-watch-'));
    const appFile = join(root, 'app', 'src', 'App.ts');
    const packageFile = join(root, 'packages', 'ui', 'src', 'Card.ts');
    const story = join(root, 'packages', 'ui', 'src', 'Card.stories.ts');
    mkdirSync(join(root, 'app', 'src'), { recursive: true });
    mkdirSync(join(root, 'packages', 'ui', 'src'), { recursive: true });
    writeFileSync(join(root, 'app', 'tsconfig.json'), '{}');
    writeFileSync(join(root, 'packages', 'ui', 'package.json'), '{}');
    writeFileSync(appFile, 'export {};');
    writeFileSync(packageFile, 'export {};');
    const project = {
      ...createProject(appFile),
      getCommandLine: () => ({ fileNames: [appFile, packageFile] }),
    };
    manager = new ComponentMetaManager(
      { sys: { fileExists: existsSync, directoryExists: existsSync } },
      {
        parseCommandLine: () => project.getCommandLine(),
        createConfiguredProject: () => project,
        createInferredProject: () => createProject(appFile),
      }
    );
    manager.startWatching({ always: true });
    manager.getProjectForFile(appFile);

    writeFileSync(story, 'export default {};');

    await vi.waitFor(
      () =>
        expect(project.onFilesChanged).toHaveBeenCalledWith([{ filePath: story, type: 'created' }]),
      { timeout: 5000 }
    );
  });
});

describe('ComponentMetaManager docgen tsconfig watching', () => {
  let root: string;
  let docgenDir: string;
  let trackedFile: string;
  let docgenTsconfig: string;
  let manager: ComponentMetaManager<ReturnType<typeof createProject>>;
  let projects: Map<string, ReturnType<typeof createProject>[]>;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'component-meta-docgen-watch-'));
    trackedFile = join(root, 'src', 'Button.ts');
    // Outside the project root, so no watch on the root sees it.
    docgenDir = mkdtempSync(join(tmpdir(), 'component-meta-docgen-config-'));
    docgenTsconfig = join(docgenDir, 'tsconfig.docgen.json');
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'tsconfig.json'), '{}');
    writeFileSync(trackedFile, 'export const Button = 1;');

    projects = new Map();
    manager = new ComponentMetaManager(
      { sys: { fileExists: existsSync, directoryExists: existsSync } },
      {
        parseCommandLine: () => ({ fileNames: [trackedFile] }),
        createConfiguredProject: (_commandLine, tsconfig) => {
          const project = createProject(trackedFile);
          projects.set(tsconfig, [...(projects.get(tsconfig) ?? []), project]);
          return project;
        },
        createInferredProject: () => createProject(trackedFile),
      },
      { tsconfig: docgenTsconfig }
    );
  });

  afterEach(() => {
    manager.dispose();
    rmSync(root, { recursive: true, force: true });
    rmSync(docgenDir, { recursive: true, force: true });
  });

  const docgenProjects = () => projects.get(docgenTsconfig) ?? [];

  it('uses a docgen tsconfig that is created after watching starts', async () => {
    vi.spyOn(once, 'error').mockImplementation(() => undefined);
    manager.startWatching({ always: true });
    expect(() => manager.getProjectForFile(trackedFile)).toThrow(docgenTsconfig);

    writeFileSync(docgenTsconfig, '{}');

    await vi.waitFor(
      () => expect(manager.getProjectForFile(trackedFile)).toBe(docgenProjects()[0]),
      { timeout: 5000 }
    );
  });

  it('survives a file event that fails', async () => {
    writeFileSync(docgenTsconfig, '{}');
    manager.startWatching({ always: true });
    const project = manager.getProjectForFile(trackedFile);
    const hasSourceFile = vi.spyOn(project, 'hasSourceFile').mockImplementation(() => {
      throw new Error('the tsconfig is gone');
    });

    writeFileSync(join(docgenDir, 'created.ts'), '');

    // An error that escapes the watcher would fail the run as an uncaught exception.
    await vi.waitFor(() => expect(hasSourceFile).toHaveBeenCalled(), { timeout: 5000 });
  });

  it('rebuilds the docgen project after an atomic save of the docgen tsconfig', async () => {
    writeFileSync(docgenTsconfig, '{}');
    manager.startWatching({ always: true });
    const first = manager.getProjectForFile(trackedFile);
    expect(first).toBe(docgenProjects()[0]);

    writeFileSync(`${docgenTsconfig}.tmp`, '{ }');
    renameSync(`${docgenTsconfig}.tmp`, docgenTsconfig);

    await vi.waitFor(() => expect(first.dispose).toHaveBeenCalled(), { timeout: 5000 });
    expect(manager.getProjectForFile(trackedFile)).toBe(docgenProjects().at(-1));
    expect(docgenProjects().length).toBeGreaterThan(1);
  });
});

describe('ComponentMetaManager heap-pressure recycle', () => {
  type Project = ReturnType<typeof createProject>;

  class RecyclingManager extends ComponentMetaManager<Project> {
    recycleIfHeapPressured = (batchProjects?: Iterable<Project>) =>
      this.recycleProjectsIfHeapPressured(batchProjects);
  }

  const file = '/project/app/Button.ts';
  const otherFile = '/project/lib/Card.ts';
  const filesByTsconfig: Record<string, string> = {
    '/project/app/tsconfig.json': file,
    '/project/lib/tsconfig.json': otherFile,
  };

  const setup = ({ sharesParsedFiles }: { sharesParsedFiles: boolean }) => {
    const createConfiguredProject = vi.fn((_commandLine: unknown, tsconfig: string) =>
      createProject(filesByTsconfig[tsconfig])
    );
    const manager = new RecyclingManager(
      {
        sys: {
          fileExists: (path) => normalize(path) in filesByTsconfig,
          directoryExists: () => true,
        },
      },
      {
        parseCommandLine: (tsconfig) => ({ fileNames: [filesByTsconfig[tsconfig]] }),
        createConfiguredProject,
        createInferredProject: () => createProject(file),
        sharesParsedFiles,
      }
    );
    return { manager, createConfiguredProject, project: manager.getProjectForFile(file) };
  };

  const setHeapUsed = (heapUsed: number) =>
    vi.spyOn(process, 'memoryUsage').mockReturnValue({ heapUsed } as NodeJS.MemoryUsage);

  beforeEach(() => {
    vi.spyOn(once, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the projects while the heap is below the threshold', () => {
    const { manager, project } = setup({ sharesParsedFiles: true });
    setHeapUsed(0);

    expect(manager.recycleIfHeapPressured([project])).toBe(false);
    expect(project.dispose).not.toHaveBeenCalled();
    expect(manager.getProjectForFile(file)).toBe(project);
  });

  it('builds the replacement of a batch project before it disposes the project', () => {
    const { manager, project } = setup({ sharesParsedFiles: true });
    setHeapUsed(Number.POSITIVE_INFINITY);

    expect(manager.recycleIfHeapPressured([project])).toBe(true);

    const replacement = manager.getProjectForFile(file);
    expect(replacement).not.toBe(project);
    expect(replacement.getSourceFilePaths.mock.invocationCallOrder[0]).toBeLessThan(
      project.dispose.mock.invocationCallOrder[0]
    );
  });

  it('disposes the other projects before it builds a replacement', () => {
    const { manager, project } = setup({ sharesParsedFiles: true });
    const otherProject = manager.getProjectForFile(otherFile);
    setHeapUsed(Number.POSITIVE_INFINITY);

    manager.recycleIfHeapPressured([project]);

    const replacement = manager.getProjectForFile(file);
    expect(otherProject.dispose.mock.invocationCallOrder[0]).toBeLessThan(
      replacement.getSourceFilePaths.mock.invocationCallOrder[0]
    );
  });

  it('disposes a batch project whose replacement fails to build', () => {
    const { manager, project, createConfiguredProject } = setup({ sharesParsedFiles: true });
    createConfiguredProject.mockImplementationOnce(() => ({
      ...createProject(file),
      getSourceFilePaths: vi.fn(() => {
        throw new Error('The program failed to build');
      }),
    }));
    setHeapUsed(Number.POSITIVE_INFINITY);

    expect(manager.recycleIfHeapPressured([project])).toBe(true);
    expect(project.dispose).toHaveBeenCalledOnce();
  });

  it('disposes a project the batch did not use without a replacement', () => {
    const { manager, project, createConfiguredProject } = setup({ sharesParsedFiles: true });
    setHeapUsed(Number.POSITIVE_INFINITY);

    manager.recycleIfHeapPressured([]);

    expect(project.dispose).toHaveBeenCalledOnce();
    expect(createConfiguredProject).toHaveBeenCalledOnce();
  });

  it('disposes a batch project without a replacement when projects share no parsed files', () => {
    const { manager, project, createConfiguredProject } = setup({ sharesParsedFiles: false });
    setHeapUsed(Number.POSITIVE_INFINITY);

    manager.recycleIfHeapPressured([project]);

    expect(project.dispose).toHaveBeenCalledOnce();
    expect(createConfiguredProject).toHaveBeenCalledOnce();
  });
});

describe('ComponentMetaManager docgen tsconfig', () => {
  const button = '/project/src/components/Button.ts';
  const card = '/project/src/components/Card.ts';
  const page = '/project/src/app/Page.ts';
  const appTsconfig = '/project/tsconfig.json';
  const docgenTsconfig = '/project/.storybook/tsconfig.docgen.json';
  const componentsTsconfig = '/project/tsconfig.components.json';

  type CommandLine = {
    fileNames: string[];
    rootFileNames?: string[];
    projectReferences?: { path: string }[];
  };

  const setup = (
    commandLines: Record<string, CommandLine>,
    options?: {
      programFiles?: string[];
      parseMissingAsEmpty?: boolean;
      reachedFiles?: Record<string, string[]>;
    }
  ) => {
    const createConfiguredProject = vi.fn((commandLine: CommandLine, tsconfig: string) => ({
      tsconfig,
      roots: commandLine.rootFileNames,
      getCommandLine: () => commandLine,
      hasSourceFile: (fileName: string) =>
        commandLine.fileNames.includes(fileName) ||
        (tsconfig === docgenTsconfig && !!options?.programFiles?.includes(fileName)) ||
        !!options?.reachedFiles?.[tsconfig]?.includes(fileName),
      ensureFiles: vi.fn(),
      onFilesChanged: vi.fn(),
      getSourceFilePaths: vi.fn(() => []),
      dispose: vi.fn(),
    }));
    return (tsconfig?: string, programOptions?: { programRoots?: 'full'; previewFile?: string }) =>
      new ComponentMetaManager(
        {
          sys: {
            fileExists: (path) => normalize(path) in commandLines,
            directoryExists: () => false,
          },
        },
        {
          parseCommandLine: (tsconfigPath) => {
            if (!(tsconfigPath in commandLines)) {
              if (options?.parseMissingAsEmpty) {
                return { fileNames: [] };
              }
              throw new Error(`Cannot read ${tsconfigPath}`);
            }
            return commandLines[tsconfigPath];
          },
          createConfiguredProject,
          createInferredProject: () => createConfiguredProject({ fileNames: [] }, 'inferred'),
        },
        { tsconfig, ...programOptions }
      );
  };

  const appCommandLine = { fileNames: [button, card, page] };

  beforeEach(() => {
    vi.spyOn(once, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the docgen tsconfig for a file that it includes', () => {
    const createManager = setup({
      [appTsconfig]: appCommandLine,
      [docgenTsconfig]: { fileNames: [button] },
    });

    expect(createManager(docgenTsconfig).getProjectForFile(button).tsconfig).toBe(docgenTsconfig);
    expect(createManager().getProjectForFile(button).tsconfig).toBe(appTsconfig);
  });

  it('uses the docgen tsconfig for a file that its program reaches through an import', () => {
    const createManager = setup(
      { [appTsconfig]: appCommandLine, [docgenTsconfig]: { fileNames: [button] } },
      { programFiles: [card] }
    );

    expect(createManager(docgenTsconfig).getProjectForFile(card).tsconfig).toBe(docgenTsconfig);
  });

  it('uses a tsconfig that the docgen tsconfig references', () => {
    const createManager = setup({
      [appTsconfig]: appCommandLine,
      [docgenTsconfig]: { fileNames: [], projectReferences: [{ path: componentsTsconfig }] },
      [componentsTsconfig]: { fileNames: [button] },
    });

    expect(createManager(docgenTsconfig).getProjectForFile(button).tsconfig).toBe(
      componentsTsconfig
    );
  });

  it('uses the docgen tsconfig for a file that it does not include', () => {
    const createManager = setup({
      [appTsconfig]: appCommandLine,
      [docgenTsconfig]: { fileNames: [button] },
    });

    expect(createManager(docgenTsconfig).getProjectForFile(page).tsconfig).toBe(docgenTsconfig);
  });

  it('uses the docgen tsconfig for a file that none of its project references lists', () => {
    const createManager = setup({
      [appTsconfig]: appCommandLine,
      [docgenTsconfig]: { fileNames: [], projectReferences: [{ path: componentsTsconfig }] },
      [componentsTsconfig]: { fileNames: [button] },
    });

    expect(createManager(docgenTsconfig).getProjectForFile(page).tsconfig).toBe(docgenTsconfig);
  });

  describe('getProjectForFiles', () => {
    const story = '/project/stories/Button.stories.ts';
    const libTsconfig = '/project/lib/tsconfig.json';
    const libButton = '/project/lib/Button.ts';

    it('uses the tsconfig of the first file that a tsconfig includes', () => {
      const manager = setup({
        [appTsconfig]: appCommandLine,
        [libTsconfig]: { fileNames: [libButton] },
      })();

      expect(manager.getProjectForFiles([story, button]).tsconfig).toBe(appTsconfig);
      expect(manager.getProjectForFiles([page, libButton]).tsconfig).toBe(appTsconfig);
      expect(manager.getProjectForFiles([story, libButton]).tsconfig).toBe(libTsconfig);
    });

    it('prefers the tsconfig that includes a later file to one whose program only reaches the first', () => {
      const otherTsconfig = '/other/tsconfig.json';
      const otherStory = '/other/stories/Button.stories.ts';
      const linkedButton = '/linked/Button.ts';
      const manager = setup(
        {
          [appTsconfig]: { fileNames: [story] },
          [otherTsconfig]: { fileNames: [otherStory] },
        },
        { reachedFiles: { [appTsconfig]: [linkedButton] } }
      )();

      expect(manager.getProjectForFiles([linkedButton, story]).tsconfig).toBe(appTsconfig);
      expect(manager.getProjectForFiles([linkedButton, otherStory]).tsconfig).toBe(otherTsconfig);
      expect(manager.getProjectForFiles([linkedButton]).tsconfig).toBe(appTsconfig);
    });

    it('puts the first file in the inferred project when no tsconfig includes any', () => {
      const manager = setup({ [appTsconfig]: appCommandLine })();

      const project = manager.getProjectForFiles([story, '/project/stories/Local.ts']);

      expect(project.tsconfig).toBe('inferred');
      expect(project.ensureFiles).toHaveBeenCalledWith([story]);
    });

    it.each([{ order: ['docs', 'shared'] }, { order: ['shared', 'docs'] }])(
      'gives a batch the same projects for the order $order, also when looked up again',
      ({ order }) => {
        // The root tsconfig includes everything; the docs app's own tsconfig only its `src`. The
        // shared component has no tsconfig of its own, so looking it up finds the root tsconfig.
        const rootTsconfig = '/repo/tsconfig.json';
        const docsTsconfig = '/repo/apps/docs/tsconfig.json';
        const docsStory = '/repo/apps/docs/stories/Docs.stories.ts';
        const docsComponent = '/repo/apps/docs/src/Docs.ts';
        const sharedStory = '/repo/apps/docs/stories/Shared.stories.ts';
        const sharedComponent = '/repo/libs/shared/Shared.ts';
        const manager = setup({
          [rootTsconfig]: { fileNames: [docsStory, docsComponent, sharedStory, sharedComponent] },
          [docsTsconfig]: { fileNames: [docsComponent] },
        })();
        const groups = {
          docs: { projectFiles: [docsStory, docsComponent] as const, files: [docsStory] },
          shared: { projectFiles: [sharedStory, sharedComponent] as const, files: [sharedStory] },
        };

        const batchFiles = manager.groupFilesByProject(
          order.map((name) => groups[name as keyof typeof groups])
        );

        expect([...batchFiles].map(([project, files]) => [project.tsconfig, files])).toEqual([
          [rootTsconfig, order.map((name) => groups[name as keyof typeof groups].files[0])],
        ]);
        expect(manager.getProjectForFiles(groups.docs.projectFiles).tsconfig).toBe(rootTsconfig);
      }
    );
  });

  it('reports an error instead of using the closest tsconfig when it cannot read the docgen tsconfig', () => {
    const createManager = setup({ [appTsconfig]: appCommandLine });

    expect(() => createManager(docgenTsconfig).getProjectForFile(button)).toThrow(docgenTsconfig);
    expect(once.error).toHaveBeenCalledWith(expect.stringContaining(docgenTsconfig));
  });

  it('reports an error instead of using the closest tsconfig when the docgen tsconfig does not exist', () => {
    // TypeScript parses a missing file as `{}` instead of throwing.
    const createManager = setup({ [appTsconfig]: appCommandLine }, { parseMissingAsEmpty: true });

    expect(() => createManager(docgenTsconfig).getProjectForFile(button)).toThrow(docgenTsconfig);
    expect(once.error).toHaveBeenCalledWith(expect.stringContaining(docgenTsconfig));
  });

  const preview = '/project/.storybook/preview.ts';

  it.each([
    [undefined, undefined, appTsconfig, ['/project/src/Button.stories.tsx', preview]],
    [
      undefined,
      'full' as const,
      appTsconfig,
      ['/project/src/Button.stories.tsx', '/project/src/Button.tsx', preview],
    ],
    [
      docgenTsconfig,
      undefined,
      docgenTsconfig,
      ['/project/src/Button.stories.tsx', '/project/src/Button.tsx', preview],
    ],
  ])(
    'with tsconfig %s and programRoots %s, uses %s and roots on %j',
    (tsconfigOption, programRoots, tsconfig, roots) => {
      const component = '/project/src/Button.tsx';
      const commandLine = { fileNames: ['/project/src/Button.stories.tsx', component] };
      const createManager = setup({ [appTsconfig]: commandLine, [docgenTsconfig]: commandLine });

      expect(
        createManager(tsconfigOption, { programRoots, previewFile: preview }).getProjectForFile(
          component
        )
      ).toMatchObject({
        tsconfig,
        roots,
      });
    }
  );
});

describe('watchingIsCheap', () => {
  it.each([
    ['linux', '22.22.3', false],
    ['linux', '24.13.1', false],
    ['linux', '24.14.0', true],
    ['linux', '25.9.0', false],
    ['linux', '26.0.0', true],
    ['darwin', '22.22.3', true],
    ['win32', '22.22.3', true],
  ])('on %s with Node %s is %s', (platform, nodeVersion, cheap) => {
    expect(watchingIsCheap(platform, nodeVersion)).toBe(cheap);
  });
});

describe('ComponentMetaManager.ensureFiles', () => {
  let root: string;

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  // A tsconfig that includes `src`, and files in `outside` that no tsconfig includes.
  const setup = () => {
    root = mkdtempSync(join(tmpdir(), 'component-meta-batch-'));
    const file = (path: string) => {
      const filePath = join(root, path);
      mkdirSync(join(filePath, '..'), { recursive: true });
      writeFileSync(filePath, '');
      return normalize(filePath);
    };
    writeFileSync(join(root, 'tsconfig.json'), '{}');
    const [button, card, icon, badge] = [
      file('src/Button.ts'),
      file('src/Card.ts'),
      file('outside/Icon.ts'),
      file('outside/Badge.ts'),
    ];
    const project = (fileNames: string[]) => ({
      ...createProject(fileNames[0]),
      getCommandLine: () => ({ fileNames }),
    });
    const configured = project([button, card]);
    const inferred = project([]);
    const manager = new ComponentMetaManager<ReturnType<typeof project>>(
      { sys: { fileExists: existsSync, directoryExists: existsSync } },
      {
        parseCommandLine: () => configured.getCommandLine(),
        createConfiguredProject: () => configured,
        createInferredProject: () => inferred,
      }
    );
    return { manager, configured, inferred, button, card, icon, badge };
  };

  it('gives each project its files of a call together', () => {
    const { manager, configured, inferred, button, card, icon, badge } = setup();

    manager.ensureFiles([button, icon, card, badge, button]);

    expect(configured.ensureFiles.mock.calls).toEqual([[[button, card]]]);
    expect(inferred.ensureFiles.mock.calls).toEqual([[[icon, badge]]]);
    expect(manager.getProjectForFile(card)).toBe(configured);
    expect(manager.getProjectForFile(badge)).toBe(inferred);
  });

  it('still gives a project its file when the files of a call do not join', () => {
    const { manager, configured, button, card } = setup();
    configured.ensureFiles.mockImplementationOnce(() => {
      throw new Error('TypeScript dropped the program');
    });

    manager.ensureFiles([button, card]);

    expect(manager.getProjectForFile(button)).toBe(configured);
  });

  it('reloads a configured project when an extended base tsconfig changes on disk', () => {
    root = mkdtempSync(join(tmpdir(), 'component-meta-extends-'));
    const baseConfigPath = join(root, 'tsconfig.base.json');
    const leafConfigPath = join(root, 'tsconfig.json');
    const buttonPath = join(root, 'src/Button.ts');
    mkdirSync(join(buttonPath, '..'), { recursive: true });
    writeFileSync(baseConfigPath, JSON.stringify({ compilerOptions: { strictNullChecks: true } }));
    writeFileSync(leafConfigPath, JSON.stringify({ extends: './tsconfig.base.json' }));
    writeFileSync(buttonPath, 'export const Button = () => null;');
    const normalizedButton = normalize(buttonPath);

    const created: Array<ReturnType<typeof createProject>> = [];
    const manager = new ComponentMetaManager<ReturnType<typeof createProject>>(
      { sys: { fileExists: existsSync, directoryExists: existsSync } },
      {
        parseCommandLine: () => ({ fileNames: [normalizedButton] }),
        createConfiguredProject: () => {
          const project = createProject(normalizedButton);
          created.push(project);
          return project;
        },
        createInferredProject: () => createProject(''),
      }
    );

    const first = manager.getProjectForFile(normalizedButton);
    expect(created).toHaveLength(1);
    expect(manager.getProjectForFile(normalizedButton)).toBe(first);

    // Edit the extended base tsconfig without touching the leaf tsconfig.
    writeFileSync(baseConfigPath, JSON.stringify({ compilerOptions: { strictNullChecks: false } }));
    const future = new Date(Date.now() + 10_000);
    utimesSync(baseConfigPath, future, future);

    const second = manager.getProjectForFile(normalizedButton);
    expect(created).toHaveLength(2);
    expect(second).not.toBe(first);
    expect(first.dispose).toHaveBeenCalledTimes(1);
  });
});

describe('ComponentMetaManager getOwnedFileNames', () => {
  const createVirtualManager = ({
    configs,
    docgenTsconfig,
  }: {
    configs: Record<
      string,
      { fileNames: string[]; projectReferences?: ReadonlyArray<{ path: string }> }
    >;
    docgenTsconfig?: string;
  }) => {
    const createConfiguredProject = vi.fn(
      (commandLine: ProjectCommandLine): ComponentMetaProjectBase => ({
        getCommandLine: () => commandLine,
        hasSourceFile: () => false,
        ensureFiles: vi.fn(),
        onFilesChanged: vi.fn(),
        getSourceFilePaths: () => commandLine.fileNames,
        dispose: vi.fn(),
      })
    );
    const manager = new ComponentMetaManager<ComponentMetaProjectBase>(
      {
        sys: {
          fileExists: (p) => normalize(p) in configs,
          directoryExists: () => false,
        },
      },
      {
        parseCommandLine: (tsconfig) => {
          const cfg = configs[normalize(tsconfig)];
          if (!cfg) {
            throw new Error(`missing tsconfig ${tsconfig}`);
          }
          return { ...cfg };
        },
        createConfiguredProject,
        createInferredProject: () => createProject(''),
      },
      docgenTsconfig ? { tsconfig: docgenTsconfig } : undefined
    );
    return { manager, createConfiguredProject };
  };

  it('excludes files claimed by a nested tsconfig without creating a project for it, while keeping files the nested tsconfig excludes', () => {
    const rootTsconfig = '/repo/tsconfig.json';
    const webappTsconfig = '/repo/services/webapp/tsconfig.json';
    const emailStory = '/repo/lib/emails/Build.stories.tsx';
    const webappStory = '/repo/services/webapp/Button.stories.tsx';
    const excludedWebappStory = '/repo/services/webapp/Legacy.stories.tsx';

    const { manager, createConfiguredProject } = createVirtualManager({
      configs: {
        [rootTsconfig]: {
          fileNames: [emailStory, webappStory, excludedWebappStory],
        },
        [webappTsconfig]: {
          // Includes Button.stories.tsx, excludes Legacy.stories.tsx (so ancestor root owns Legacy).
          fileNames: [webappStory],
        },
      },
    });

    const rootProject = manager.getProjectForFile(emailStory);
    expect(createConfiguredProject).toHaveBeenCalledTimes(1);

    const owned = rootProject.getCommandLine().getOwnedFileNames?.();
    expect(owned).toEqual([emailStory, excludedWebappStory]);
    // Ownership filtering parses the nested tsconfig command line only; it never builds its program.
    expect(createConfiguredProject).toHaveBeenCalledTimes(1);
    // Matches `getProjectForFile` ownership for every file.
    expect(manager.getProjectForFile(excludedWebappStory)).toBe(rootProject);
  });

  it('owns every file in an explicit docgenTsconfig even when standard tsconfig.json files exist', () => {
    const rootTsconfig = '/repo/tsconfig.json';
    const nestedTsconfig = '/repo/packages/a/tsconfig.json';
    const docgenTsconfig = '/repo/tsconfig.docgen.json';
    const buttonStory = '/repo/packages/a/Button.stories.tsx';
    const cardStory = '/repo/packages/b/Card.stories.tsx';

    const { manager, createConfiguredProject } = createVirtualManager({
      configs: {
        [rootTsconfig]: { fileNames: [buttonStory, cardStory] },
        [nestedTsconfig]: { fileNames: [buttonStory] },
        [docgenTsconfig]: { fileNames: [buttonStory, cardStory] },
      },
      docgenTsconfig,
    });

    const docgenProject = manager.getProjectForFile(buttonStory);
    expect(docgenProject.getCommandLine().getOwnedFileNames?.()).toEqual([buttonStory, cardStory]);
    expect(createConfiguredProject).toHaveBeenCalledTimes(1);
  });

  it('follows project reference precedence for solution-style tsconfigs without creating sibling projects', () => {
    const rootTsconfig = '/repo/tsconfig.json';
    const appTsconfig = '/repo/tsconfig.app.json';
    const nodeTsconfig = '/repo/tsconfig.node.json';
    const sharedStory = '/repo/src/Shared.stories.tsx';
    const appOnlyStory = '/repo/src/Button.stories.tsx';

    const { manager, createConfiguredProject } = createVirtualManager({
      configs: {
        [rootTsconfig]: {
          fileNames: [],
          projectReferences: [{ path: appTsconfig }, { path: nodeTsconfig }],
        },
        [appTsconfig]: { fileNames: [appOnlyStory, sharedStory] },
        // `findMatchTSConfig` walks references in reverse order, so `nodeTsconfig` outranks `appTsconfig`.
        [nodeTsconfig]: { fileNames: [sharedStory] },
      },
    });

    const appProject = manager.getProjectForFile(appOnlyStory);
    const createdBeforeOwnershipCheck = createConfiguredProject.mock.calls.length;

    expect(appProject.getCommandLine().getOwnedFileNames?.()).toEqual([appOnlyStory]);
    expect(createConfiguredProject).toHaveBeenCalledTimes(createdBeforeOwnershipCheck);
  });

  it('recomputes cached getOwnedFileNames when a nested tsconfig changes via onConfigChanged', () => {
    const rootTsconfig = '/repo/tsconfig.json';
    const nestedTsconfig = '/repo/packages/sub/tsconfig.json';
    const rootStory = '/repo/src/Root.stories.tsx';
    const subStory = '/repo/packages/sub/Sub.stories.tsx';
    const configs: Record<string, { fileNames: string[] }> = {
      [rootTsconfig]: { fileNames: [rootStory, subStory] },
      [nestedTsconfig]: { fileNames: [subStory] },
    };

    const { manager } = createVirtualManager({ configs });
    const rootProject = manager.getProjectForFile(rootStory);
    expect(rootProject.getCommandLine().getOwnedFileNames?.()).toEqual([rootStory]);

    // Nested tsconfig now excludes Sub.stories.tsx; onConfigChanged bumps configGeneration so
    // the parent project's cached owned-file list recomputes instead of staying stale.
    configs[nestedTsconfig] = { fileNames: [] };
    manager.onConfigChanged(nestedTsconfig, 'changed');

    expect(rootProject.getCommandLine().getOwnedFileNames?.()).toEqual([rootStory, subStory]);
  });
});
