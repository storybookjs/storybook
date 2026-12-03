import {
  type FSWatcher,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { once } from 'storybook/internal/node-logger';

import { join, normalize } from 'pathe';

import { ComponentMetaManager } from './ComponentMetaManager.ts';
import type { DocgenRootSelector } from './docgen-root-files.ts';
import type { ComponentMetaProjectBase, FileChange } from './types.ts';

const isWindows = process.platform === 'win32';

const createProject = (trackedFile: string) =>
  ({
    getCommandLine: () => ({ fileNames: [trackedFile] }),
    hasSourceFile: (fileName: string) => fileName === trackedFile,
    ensureFiles: vi.fn(),
    onFilesChanged: vi.fn<(changes: FileChange[]) => void>(),
    getSourceFilePaths: vi.fn(() => []),
    rootsOnStories: false as boolean,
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
    manager.startWatching();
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

  it.each([
    { rootsOnStories: true, type: 'changed' },
    { rootsOnStories: false, type: 'created' },
  ])(
    'reports an atomic save of a file the tsconfig lists but the program lacks as $type when rootsOnStories is $rootsOnStories',
    async ({ rootsOnStories, type }) => {
      const listedFile = join(root, 'src', 'Listed.ts');
      project.getCommandLine = () => ({ fileNames: [join(root, 'src', 'Button.ts'), listedFile] });
      project.rootsOnStories = rootsOnStories;

      writeFileSync(`${listedFile}.tmp`, 'export const Listed = 1;');
      renameSync(`${listedFile}.tmp`, listedFile);

      await vi.waitFor(
        () => expect(project.onFilesChanged).toHaveBeenCalledWith([{ filePath: listedFile, type }]),
        { timeout: 5000 }
      );
    }
  );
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
      { docgenTsconfig }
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
    manager.startWatching();
    expect(() => manager.getProjectForFile(trackedFile)).toThrow(docgenTsconfig);

    writeFileSync(docgenTsconfig, '{}');

    await vi.waitFor(
      () => expect(manager.getProjectForFile(trackedFile)).toBe(docgenProjects()[0]),
      { timeout: 5000 }
    );
  });

  it('rebuilds the docgen project after an atomic save of the docgen tsconfig', async () => {
    writeFileSync(docgenTsconfig, '{}');
    manager.startWatching();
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

  type CommandLine = { fileNames: string[]; projectReferences?: { path: string }[] };

  const setup = (
    commandLines: Record<string, CommandLine>,
    options?: { programFiles?: string[]; parseMissingAsEmpty?: boolean; rootsOnStories?: true }
  ) => {
    const createConfiguredProject = vi.fn(
      (
        commandLine: CommandLine,
        tsconfig: string,
        _getCommandLine?: () => CommandLine,
        rootSelector?: DocgenRootSelector
      ) => {
        // A project that roots on stories asks the selector while it is created, as native does.
        commandLine.fileNames.forEach((fileName) => rootSelector?.isRoot(fileName));
        return createFakeProject(commandLine, tsconfig);
      }
    );
    const createFakeProject = (commandLine: CommandLine, tsconfig: string) => ({
      tsconfig,
      getCommandLine: () => commandLine,
      hasSourceFile: (fileName: string) =>
        commandLine.fileNames.includes(fileName) ||
        (tsconfig === docgenTsconfig && !!options?.programFiles?.includes(fileName)),
      ensureFiles: vi.fn(),
      onFilesChanged: vi.fn(),
      getSourceFilePaths: vi.fn(() => []),
      dispose: vi.fn(),
    });
    return (tsconfig?: string) =>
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
          rootsOnStories: options?.rootsOnStories,
        },
        { docgenTsconfig: tsconfig }
      );
  };

  const appCommandLine = { fileNames: [button, card, page] };

  beforeEach(() => {
    vi.spyOn(once, 'error').mockImplementation(() => undefined);
    vi.spyOn(once, 'warn').mockImplementation(() => undefined);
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
  it.each([undefined, 'stories-only'])(
    'routes a file through the root tsconfig references like tsserver, with docgenTsconfig %s',
    (docgenTsconfigValue) => {
      const root = '/repo/tsconfig.json';
      const pkg = '/repo/pkg/tsconfig.json';
      const other = '/repo/x/tsconfig.json';
      const nested = '/repo/pkg/a/tsconfig.json';
      const file = '/repo/pkg/a/f.ts';
      const createManager = setup(
        {
          // The root lists z.ts, so the first lookup stops at the root before it reaches pkg.
          [root]: {
            fileNames: ['/repo/z.ts', '/repo/z.stories.ts'],
            projectReferences: [{ path: pkg }, { path: other }],
          },
          [pkg]: { fileNames: [file] },
          [other]: { fileNames: [file] },
          [nested]: { fileNames: [] },
        },
        { rootsOnStories: true }
      );
      const manager = createManager(docgenTsconfigValue);

      manager.getProjectForFile('/repo/z.ts');

      expect(manager.getProjectForFile(file).tsconfig).toBe(pkg);
    }
  );

  it("warns and uses the closest tsconfig for 'stories-only' when the renderer does not handle it, without treating it as a path", () => {
    const createManager = setup({ [appTsconfig]: appCommandLine });

    expect(createManager('stories-only').getProjectForFile(button).tsconfig).toBe(appTsconfig);
    expect(once.warn).toHaveBeenCalledWith(expect.stringContaining("'stories-only'"));
    expect(once.error).not.toHaveBeenCalled();
  });
});
