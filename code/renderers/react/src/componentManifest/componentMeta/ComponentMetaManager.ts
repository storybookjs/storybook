/**
 * React specialization of core's generic {@link BaseComponentMetaManager}.
 *
 * The tsconfig discovery/matching, project-reference chains, file watching, and heap-pressure
 * recycling all live in `storybook/internal/component-meta`; this file contributes what is
 * React-specific: a {@link ComponentMetaProjectFactory} for each TypeScript API, React-flavored
 * inferred-project compiler options, and the {@link ComponentMetaManager.batchExtract} surface the
 * manifest generator and docgen provider drive.
 */
import {
  ComponentMetaManager as BaseComponentMetaManager,
  type DocgenProgramOptions,
  type FileSnapshotCache,
  type ProjectCommandLine,
  parseTsconfigCommandLine,
} from 'storybook/internal/component-meta';
import { isInNodeModules } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import type ts from 'typescript';

import type { StoryRef } from '../getComponentImports.ts';
import { groupByToMap } from '../utils.ts';
import type { RawCompilerOptions } from 'typescript-native/sync';

import {
  type ComponentMetaBackend,
  type LoadedDocgenTypeScript,
  createComponentMetaBackend,
  createNativeBackend,
} from '@storybook/component-meta-typescript';

import { ComponentMetaProject } from './ComponentMetaProject.ts';
import { NativeComponentMetaProject } from './native/native-component-meta-project.ts';

// The manager's tsconfig-matching helpers are re-exported for existing consumers and tests.
export { isFileInDir, sortTSConfigs } from 'storybook/internal/component-meta';

const DEFAULT_INFERRED_OPTIONS: ts.CompilerOptions = {
  strict: true,
  esModuleInterop: true,
  allowJs: true,
  skipLibCheck: true,
};

type FsFileSnapshots = FileSnapshotCache<ts.IScriptSnapshot>;

type ManagedProject = ComponentMetaProject | NativeComponentMetaProject;

/**
 * Builds the compiler-API project factory over a snapshot cache. The cache is shared across every
 * project the factory creates (Volar Kit checker pattern) and owned by the manager, which exposes it
 * to tests; it is cleared through the factory's `dispose`.
 */
function createCompilerApiBackend(
  typescript: typeof ts,
  fsFileSnapshots: FsFileSnapshots
): ComponentMetaBackend<ComponentMetaProject, ts.ParsedCommandLine> {
  /**
   * Shared across every project so they reuse parsed+bound SourceFiles instead of each holding a
   * private copy of lib.d.ts, React's types and node_modules.
   *
   * Needs no cleanup of its own: disposing a LanguageService releases every SourceFile it holds, and
   * the registry drops an entry once its last reference goes. A heap-pressure recycle therefore
   * keeps only the files of the projects it rebuilds (`sharesParsedFiles`).
   *
   * `useCaseSensitiveFileNames` defaults to `false`, which would lowercase the registry's path keys
   * on case-sensitive filesystems, so pass the host's value explicitly.
   */
  const documentRegistry = typescript.createDocumentRegistry(
    typescript.sys.useCaseSensitiveFileNames
  );

  const factory: ComponentMetaBackend<ComponentMetaProject, ts.ParsedCommandLine>['factory'] = {
    parseCommandLine: (tsconfig) =>
      parseTsconfigCommandLine<ts.ParsedCommandLine>(typescript, tsconfig),
    createConfiguredProject: (commandLine, tsconfig, getCommandLine) =>
      new ComponentMetaProject(
        typescript,
        commandLine,
        tsconfig,
        fsFileSnapshots,
        getCommandLine,
        documentRegistry
      ),
    createInferredProject: () =>
      new ComponentMetaProject(
        typescript,
        {
          options: {
            ...DEFAULT_INFERRED_OPTIONS,
            target: typescript.ScriptTarget.Latest,
            module: typescript.ModuleKind.ESNext,
            moduleResolution: typescript.ModuleResolutionKind.Bundler,
            jsx: typescript.JsxEmit.ReactJSX,
          },
          fileNames: [],
          errors: [],
        },
        undefined,
        fsFileSnapshots,
        undefined,
        documentRegistry
      ),
    sharesParsedFiles: true,
    dispose: () => fsFileSnapshots.clear(),
  };

  return { fileSystem: typescript, factory };
}

export class ComponentMetaManager extends BaseComponentMetaManager<
  ManagedProject,
  ProjectCommandLine
> {
  // Shared mtime-cached file snapshots of the compiler API, exposed for tests; the factory clears them.
  readonly fsFileSnapshots: FsFileSnapshots;

  private readonly keepParsedFilesOnRecycle: boolean;

  /** The files a project compared with the disk in the last batch that it extracted for. */
  private readonly compared = new WeakMap<ManagedProject, { batch: object; files: Set<string> }>();

  /** The batch in which heap pressure last replaced the projects by new ones. */
  private recycledIn?: object;

  /**
   * `recycleHeapPressureRatio` is the fraction of the V8 heap limit at which the shared program(s)
   * are recycled; the memory regression gate passes `Infinity` to disable recycling and assert the
   * OOM still happens without the fix.
   *
   * `keepParsedFilesOnRecycle` is for a manager that serves one request after another, like the
   * docgen worker. A recycle then keeps the parsed files of the projects the batch used, so the next
   * request does not parse them again. Without it a recycle frees them, which suits a caller that
   * extracts everything in one batch and needs the heap for other work afterwards.
   */
  constructor(
    typescript: LoadedDocgenTypeScript,
    recycleHeapPressureRatio?: number,
    {
      keepParsedFilesOnRecycle = false,
      ...programOptions
    }: DocgenProgramOptions & { keepParsedFilesOnRecycle?: boolean } = {}
  ) {
    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/kit/lib/createChecker.ts#L83
    const fsFileSnapshots: FsFileSnapshots = new Map();
    const { fileSystem, factory } = createComponentMetaBackend(typescript, {
      compiler: (compilerApi) => createCompilerApiBackend(compilerApi, fsFileSnapshots),
      native: (modules) =>
        createNativeBackend(modules, NativeComponentMetaProject, {
          ...(DEFAULT_INFERRED_OPTIONS as RawCompilerOptions),
          target: modules.ast.ScriptTarget.Latest,
          module: modules.sync.ModuleKind.ESNext,
          moduleResolution: modules.sync.ModuleResolutionKind.Bundler,
          jsx: modules.sync.JsxEmit.ReactJSX,
        }),
    });
    super(fileSystem, factory, { recycleHeapPressureRatio, ...programOptions });
    this.fsFileSnapshots = fsFileSnapshots;
    this.keepParsedFilesOnRecycle = keepParsedFilesOnRecycle;
  }

  /**
   * Batch-extract component props across all entries, grouping by tsconfig project so each project
   * builds its TS program only once.
   */
  batchExtract(entries: StoryRef[], batchFiles?: Map<ManagedProject, string[]>): void {
    const extractable = entries.filter(isExtractable);
    this.discoverTsConfigsFor(extractable.map(projectFilesOf));
    const byProject = groupByToMap(extractable, (storyRef) =>
      this.getProjectForFiles(projectFilesOf(storyRef))
    );

    for (const [project, projectEntries] of byProject) {
      // A project compares the files of a batch with the disk once: at its first extraction, which
      // gets every file of the batch. The rest of the batch reads the program as that left it.
      const filesOfBatch = batchFiles?.get(project) ?? [];
      const files = [...projectEntries.flatMap(filesOf), ...filesOfBatch];
      const comparedWithDisk = !!batchFiles && this.hasCompared(project, batchFiles, files);
      const holdsBatchFiles = this.addBatchFiles(project, batchFiles);
      try {
        project.extractPropsFromStories(
          projectEntries,
          [...this.requestFiles(), ...filesOfBatch],
          comparedWithDisk
        );
        if (batchFiles && !comparedWithDisk) {
          // A file that did not join the program was not compared.
          const compared = holdsBatchFiles ? files : projectEntries.flatMap(filesOf);
          this.addCompared(project, batchFiles, compared);
        }
      } catch (err) {
        logger.debug(`[reactComponentMeta] Batch extraction failed: ${err}`);
      }
    }

    if (
      this.recycleProjectsIfHeapPressured(this.keepParsedFilesOnRecycle ? byProject.keys() : [])
    ) {
      batchFiles?.clear();
      this.recycledIn = batchFiles;
    }
  }

  private addCompared(project: ManagedProject, batch: object, files: string[]): void {
    const compared = this.compared.get(project);
    if (compared?.batch === batch) {
      files.forEach((file) => compared.files.add(file));
    } else {
      this.compared.set(project, { batch, files: new Set(files) });
    }
  }

  // Whether `project` holds `files` as they were on disk when `batch` started or later.
  private hasCompared(project: ManagedProject, batch: object, files: string[]): boolean {
    // A project made during the batch read every file it holds from the disk since.
    if (this.recycledIn === batch) {
      return true;
    }
    const compared = this.compared.get(project);
    return compared?.batch === batch && files.every((file) => compared.files.has(file));
  }

  private addBatchFiles(
    project: ManagedProject,
    batchFiles: Map<ManagedProject, string[]> | undefined
  ): boolean {
    const files = batchFiles?.get(project) ?? [];
    batchFiles?.delete(project);
    try {
      project.ensureFiles(files);
      return true;
    } catch (err) {
      // The native TypeScript backend can throw here. The extraction then adds its own files.
      logger.debug(`[reactComponentMeta] Adding the batch files failed: ${err}`);
      return false;
    }
  }
}

// The files of a story that its project reads: the ones `extractPropsFromStories` adds to it.
const filesOf = ({ storyPath, component }: StoryRef): string[] =>
  component?.path ? [storyPath, component.path] : [storyPath];

export const isExtractable = (
  storyRef: StoryRef
): storyRef is StoryRef & { component: { path: string; importName: string } } =>
  !!storyRef.component?.path && !!storyRef.component.importName;

/**
 * The files whose tsconfig reads a story's component, in order: the story, whose JSX pins a generic
 * component's type, then the component, so a story that no tsconfig includes is read with the
 * tsconfig of the component it documents. A component in `node_modules` is no file of the project:
 * a tsconfig would match it only because its program imports the package, so it adds nothing.
 */
export const projectFilesOf = ({
  storyPath,
  component,
}: StoryRef): readonly [string, ...string[]] =>
  component?.path && component.path !== storyPath && !isInNodeModules(component.path)
    ? [storyPath, component.path]
    : [storyPath];
