/**
 * Mirrors Volar-style project management patterns:
 *
 * - https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L18-L390
 * - https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProjectLs.ts#L262-L353
 * - ConfigProjects / inferredProject / rootTsConfigs / searchedDirs
 * - FindMatchTSConfig → prepareClosestRootCommandLine / findDirectIncludeTsconfig /
 *   findIndirectReferenceTsconfig / findTSConfig / getReferencesChains / getCommandLine
 * - GetOrCreateConfiguredProject / getOrCreateInferredProject
 * - SortTSConfigs / isFileInDir
 * - Config change handler (Created / Changed+Deleted dispose pattern)
 *
 * Plus our own file watching layer (fs.watch + debounce) since we're a standalone Node.js process,
 * not running inside an IDE.
 */
import { logger, once } from 'storybook/internal/node-logger';

import { type FSWatcher, existsSync, statSync, watch } from 'fs';
import * as path from 'path';
import { dedent } from 'ts-dedent';
import * as v8 from 'v8';

import { dirname, join, relative } from 'pathe';

import { normalizeStoryPath } from '../common/utils/paths.ts';
import { posix } from '../common/utils/posix.ts';
import { getTsconfigExtendsChain } from '../common/utils/tsconfig.ts';
import { isInNodeModules, slash } from '../shared/utils/paths.ts';
import type {
  ComponentMetaFileSystem,
  ComponentMetaProjectBase,
  ComponentMetaProjectFactory,
  DocgenProgramOptions,
  FileChange,
  ProjectCommandLine,
  StoryFilePatterns,
} from './types.ts';

// Adapted from:
// https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L18
const rootTsConfigNames = ['tsconfig.json', 'jsconfig.json'];

/**
 * Recycle (dispose + lazily rebuild) the shared TS program(s) once heap usage crosses this fraction
 * of the V8 heap limit.
 */
const RECYCLE_HEAP_PRESSURE_RATIO = 0.7;

export class ComponentMetaManager<
  P extends ComponentMetaProjectBase,
  CL extends ProjectCommandLine = ProjectCommandLine,
> {
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L34-L37
  private configProjects = new Map<string, P>();
  private configMtimes = new Map<string, Array<{ path: string; mtime: number | undefined }>>();
  private inferredProject: P | undefined;
  private rootTsConfigs = new Set<string>();
  private searchedDirs = new Set<string>();
  private referencedTsConfigs = new Map<string, string[]>();
  /** Bumped on every tsconfig create/edit/delete so cached `getOwnedFileNames` results recompute. */
  private configGeneration = 0;

  // Our own file watching layer
  private watching = false;
  private watchersByDir = new Map<string, FSWatcher>();
  private pendingEvents = new Map<
    string,
    { timeout: ReturnType<typeof setTimeout>; renamed: boolean }
  >();

  // Heap-pressure recycle: bytes of `heapUsed` past which the TS program(s) are disposed and rebuilt.
  private readonly heapRecycleThresholdBytes: number;

  private readonly docgenTsconfig: string | undefined;
  private readonly rootsOf: (fileNames: string[]) => string[];
  /** The preview file: a root of every program, and one of the files every docs request reads. */
  protected readonly previewFiles: string[];

  /**
   * `recycleHeapPressureRatio` is the fraction of the V8 heap limit at which the shared program(s) are
   * recycled (see {@link RECYCLE_HEAP_PRESSURE_RATIO}). Exposed for tuning and for the memory
   * regression gate, which passes `Infinity` to disable recycling and assert the OOM still happens
   * without the fix. Defaults to {@link RECYCLE_HEAP_PRESSURE_RATIO}.
   *
   * `tsconfig` is the absolute path of an explicit `typescript.docgenTsconfig`. It replaces the
   * closest root tsconfig for every file. Each program is built from `previewFile` and, by default,
   * its tsconfig's story and `.d.ts` files; with a `tsconfig` or `programRoots: 'full'`, from every
   * file its tsconfig includes.
   */
  constructor(
    // Structural host rather than `typeof ts`: naming the `typescript` package here would couple
    // every consumer to core's copy of it (see the rationale on ComponentMetaFileSystem). Callers
    // pass their own `typescript` module, which satisfies the shape via `ts.sys`.
    private typescript: ComponentMetaFileSystem,
    private factory: ComponentMetaProjectFactory<P, CL>,
    {
      recycleHeapPressureRatio = RECYCLE_HEAP_PRESSURE_RATIO,
      tsconfig,
      programRoots,
      previewFile,
      storyFiles,
    }: DocgenProgramOptions & { recycleHeapPressureRatio?: number } = {}
  ) {
    this.heapRecycleThresholdBytes = Math.floor(
      v8.getHeapStatistics().heap_size_limit * recycleHeapPressureRatio
    );
    this.docgenTsconfig = tsconfig && slash(tsconfig);
    this.previewFiles = previewFile ? [slash(previewFile)] : [];
    const fromStories = !this.docgenTsconfig && programRoots !== 'full';
    const isStoryRoot = createStoryRootFilter(storyFiles);
    this.rootsOf = (fileNames) => [
      ...new Set([
        ...(fromStories ? fileNames.filter(isStoryRoot) : fileNames),
        ...this.previewFiles,
      ]),
    ];
  }

  // ---------------------------------------------------------------------------
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L70-L79
  // ---------------------------------------------------------------------------

  getProjectForFile(fileName: string): P {
    return this.getProjectForFiles([fileName]);
  }

  /**
   * The project of the first of `fileNames` that a tsconfig includes. When none is, the inferred
   * project, which takes the first file.
   */
  getProjectForFiles(fileNames: readonly [string, ...string[]]): P {
    for (const fileName of fileNames) {
      const tsconfig = this.findMatchTSConfig(fileName);
      // Adapted from:
      // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L71-L77
      // Always go through getOrCreateConfiguredProject — never raw map lookup.
      const project = tsconfig && this.getOrCreateConfiguredProject(tsconfig);
      if (project) {
        return project;
      }
    }
    return this.getOrCreateInferredProject(fileNames[0]);
  }

  /**
   * Gives every project the files that a call will extract from it, each picked as
   * {@link getProjectForFile} picks it. A project then builds its program once for them all, where
   * a file that joins at its own extraction builds a new program. It never throws: a file that
   * could not join here joins at its own extraction.
   */
  ensureFiles(fileNames: string[]): void {
    try {
      const files = [...new Set(fileNames)];
      this.discoverTsConfigsAbove(files);
      const filesByProject = Map.groupBy(files, (fileName) => {
        const tsconfig = this.findMatchTSConfig(fileName);
        return (
          (tsconfig && this.getOrCreateConfiguredProject(tsconfig)) ||
          (this.inferredProject ??= this.factory.createInferredProject())
        );
      });
      for (const [project, filesOfProject] of filesByProject) {
        try {
          // The inferred project has the preview files too, as when a file joins it alone.
          project.ensureFiles(
            project === this.inferredProject
              ? [...filesOfProject, ...this.previewFiles]
              : filesOfProject
          );
        } catch (error) {
          logger.debug(`[component-meta] Could not add the files of a call together: ${error}`);
        }
      }
    } catch (error) {
      logger.debug(`[component-meta] Could not add the files of a call together: ${error}`);
    }
  }

  /**
   * Group the files of a batch by the project that extracts them: the project of each group's
   * `projectFiles`, picked as {@link getProjectForFiles} does.
   *
   * A file goes to the project that extracts it, which is not always the project it belongs to: a
   * component can live under another tsconfig than the story that imports it.
   */
  groupFilesByProject(
    groups: { projectFiles: readonly [string, ...string[]]; files: string[] }[]
  ): Map<P, string[]> {
    this.discoverTsConfigsFor(groups.map((group) => group.projectFiles));
    const groupsByProjectFiles = Map.groupBy(groups, (group) => group.projectFiles.join('\0'));
    const filesByProject = new Map<P, Set<string>>();
    for (const sameProjectFiles of groupsByProjectFiles.values()) {
      const project = this.getProjectForFiles(sameProjectFiles[0].projectFiles);
      const files = filesByProject.get(project) ?? new Set<string>();
      filesByProject.set(project, files);
      sameProjectFiles.forEach((group) => group.files.forEach((file) => files.add(file)));
    }
    return new Map(Array.from(filesByProject, ([project, files]) => [project, [...files]]));
  }

  /**
   * Find the tsconfigs that a batch of {@link getProjectForFiles} lookups can match before any of them
   * runs, so the lookups of one batch agree whatever their order: a lookup only sees tsconfigs found so
   * far, which is also why a story looked up alone can get another tsconfig than in a batch. These
   * are the tsconfigs above each list's first file, and above the later files of the lists whose
   * first file no tsconfig includes. The later files of the other lists stay unsearched, because
   * finding a tsconfig builds its program in a watching dev server.
   */
  protected discoverTsConfigsFor(fileLists: readonly (readonly [string, ...string[]])[]): void {
    this.discoverTsConfigsAbove(fileLists.map(([first]) => first));
    this.discoverTsConfigsAbove(
      fileLists.filter(([first]) => !this.findMatchTSConfig(first)).flatMap(([, ...rest]) => rest)
    );
  }

  private discoverTsConfigsAbove(files: Iterable<string>): void {
    for (const file of files) {
      this.findMatchTSConfig(file);
    }
  }

  /**
   * Reclaim the shared program(s)' resident type-resolution cache when heap usage approaches the V8
   * limit, preventing the next extraction's spike from OOMing the dev server. Callers with a
   * batch-extraction surface invoke this after each batch.
   *
   * A factory that shares parsed files keeps those of `batchProjects`, the projects the batch used.
   */
  protected recycleProjectsIfHeapPressured(batchProjects: Iterable<P> = []): boolean {
    if (this.configProjects.size === 0 && !this.inferredProject) {
      return false;
    }
    if (process.memoryUsage().heapUsed < this.heapRecycleThresholdBytes) {
      return false;
    }

    // We crossed the heap-pressure threshold. Recycling reclaims the type cache and usually prevents
    // the crash, but a single extraction can still exceed the cap — warn once so the user can raise
    // their memory limit rather than silently paying repeated rebuilds (or eventually crashing).
    const heapLimitMb = Math.round(v8.getHeapStatistics().heap_size_limit / (1024 * 1024));
    once.warn(dedent`
      Storybook's docgen server is nearing the Node.js memory limit (~${heapLimitMb} MB) while extracting component types, and recycled its TypeScript program to avoid an out-of-memory crash. This can briefly slow down the docs and Controls panels.

      If this happens often, raise Node's memory limit before starting Storybook, for example:
        NODE_OPTIONS="--max-old-space-size=${heapLimitMb * 2}"
    `);

    const recycledProjects = [...this.configProjects];
    const projectsToRebuild = new Set(this.factory.sharesParsedFiles ? batchProjects : []);
    this.configProjects.clear();
    this.referencedTsConfigs.clear();
    this.inferredProject?.dispose();
    this.inferredProject = undefined;
    for (const [, project] of recycledProjects) {
      if (!projectsToRebuild.has(project)) {
        project.dispose();
      }
    }
    for (const [tsconfig, project] of recycledProjects) {
      if (projectsToRebuild.has(project)) {
        try {
          // Listing the source files builds the program, which takes over the parsed files.
          this.getOrCreateConfiguredProject(tsconfig)?.getSourceFilePaths();
        } catch (err) {
          logger.debug(`[component-meta] Failed to rebuild the project of ${tsconfig}: ${err}`);
        }
        project.dispose();
      }
    }
    this.factory.recycle?.();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L101-L234
  // ---------------------------------------------------------------------------

  private findMatchTSConfig(filePath: string): string | null {
    const fileName = slash(filePath);
    this.dropChangedConfigs();

    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L104-L118
    let dir = path.dirname(fileName);
    while (true) {
      if (this.searchedDirs.has(dir)) {
        break;
      }
      this.searchedDirs.add(dir);
      for (const tsConfigName of rootTsConfigNames) {
        const tsconfigPath = slash(path.join(dir, tsConfigName));
        if (this.typescript.sys.fileExists(tsconfigPath)) {
          this.rootTsConfigs.add(tsconfigPath);
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir) {
        break;
      }
      dir = parent;
    }

    if (this.rootTsConfigs.size === 0 && !this.docgenTsconfig) {
      return null;
    }

    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L124-L138
    // Side-effect only: pre-creates the closest project via getCommandLine() so that
    // findIndirectReferenceTsconfig below can inspect its project references.
    const prepareClosestRootCommandLine = () => {
      let matches: string[] = [];
      for (const rootTsConfig of this.rootTsConfigs) {
        if (isFileInDir(fileName, path.dirname(rootTsConfig))) {
          matches.push(rootTsConfig);
        }
      }
      matches = matches.sort((a, b) => sortTSConfigs(fileName, a, b));
      if (matches.length) {
        getCommandLine(matches[0]);
      }
    };

    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L139-L147
    const findIndirectReferenceTsconfig = (roots?: string[]) => {
      return findTSConfig((tsconfig) => {
        const project = this.configProjects.get(tsconfig);
        return !!project?.hasSourceFile(fileName);
      }, roots);
    };

    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L149-L158
    const findDirectIncludeTsconfig = (roots?: string[]) => {
      return findTSConfig((tsconfig) => {
        const commandLine = getCommandLine(tsconfig);
        const fileNames = new Set(commandLine?.fileNames ?? []);
        return fileNames.has(fileName);
      }, roots);
    };

    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L160-L188
    const findTSConfig = (
      match: (tsconfig: string) => boolean,
      roots = [...this.rootTsConfigs].sort((a, b) => sortTSConfigs(fileName, a, b))
    ): string | null => {
      const checked = new Set<string>();

      for (const rootTsConfig of roots) {
        const project = this.configProjects.get(rootTsConfig);
        if (project) {
          let referenced = this.referencedTsConfigs.get(rootTsConfig);
          if (!referenced) {
            referenced = this.getReferenceOrder(rootTsConfig, (cfg) =>
              cfg === rootTsConfig ? project.getCommandLine() : getCommandLine(cfg)
            );
            this.referencedTsConfigs.set(rootTsConfig, referenced);
          }

          for (const tsconfig of referenced) {
            if (checked.has(tsconfig)) {
              continue;
            }
            checked.add(tsconfig);

            if (match(tsconfig)) {
              return tsconfig;
            }
          }
        }
      }

      return null;
    };

    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L230-L233
    const getCommandLine = (tsConfig: string) => {
      const project = this.getOrCreateConfiguredProject(tsConfig);
      return project?.getCommandLine();
    };

    if (this.docgenTsconfig) {
      // The chosen tsconfig serves every file, so a wrong path never falls back to the big program.
      if (
        !this.typescript.sys.fileExists(this.docgenTsconfig) ||
        !getCommandLine(this.docgenTsconfig)
      ) {
        const message = `Docgen cannot read the \`typescript.docgenTsconfig\` file ${this.docgenTsconfig}, so it reads no component types. Fix the path or remove the option.`;
        once.error(message);
        throw new Error(message);
      }
      const roots = [this.docgenTsconfig];
      // A file that neither the tsconfig nor its project references list joins its own program.
      return (
        findDirectIncludeTsconfig(roots) ??
        findIndirectReferenceTsconfig(roots) ??
        this.docgenTsconfig
      );
    }

    prepareClosestRootCommandLine();

    return findDirectIncludeTsconfig() ?? findIndirectReferenceTsconfig();
  }

  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L189-L229
  private getReferenceOrder(
    rootTsConfig: string,
    getCommandLine: (tsConfig: string) => ProjectCommandLine | undefined
  ): string[] {
    const rootCommandLine = getCommandLine(rootTsConfig);
    if (!rootCommandLine) {
      return [];
    }
    const getReferencesChains = (
      commandLine: ProjectCommandLine,
      tsConfig: string,
      before: string[]
    ): string[][] => {
      if (commandLine.projectReferences?.length) {
        const newChains: string[][] = [];

        for (const projectReference of commandLine.projectReferences) {
          let tsConfigPath = slash(projectReference.path);

          // fix https://github.com/johnsoncodehk/volar/issues/712
          if (this.typescript.sys.directoryExists(tsConfigPath)) {
            const newTsConfigPath = join(tsConfigPath, 'tsconfig.json');
            const newJsConfigPath = join(tsConfigPath, 'jsconfig.json');
            if (this.typescript.sys.fileExists(newTsConfigPath)) {
              tsConfigPath = newTsConfigPath;
            } else if (this.typescript.sys.fileExists(newJsConfigPath)) {
              tsConfigPath = newJsConfigPath;
            }
          }

          const beforeIndex = before.indexOf(tsConfigPath); // cycle
          if (beforeIndex >= 0) {
            newChains.push(before.slice(0, Math.max(beforeIndex, 1)));
          } else {
            const referenceCommandLine = getCommandLine(tsConfigPath);
            if (referenceCommandLine) {
              for (const chain of getReferencesChains(referenceCommandLine, tsConfigPath, [
                ...before,
                tsConfig,
              ])) {
                newChains.push(chain);
              }
            }
          }
        }

        return newChains;
      }
      return [[...before, tsConfig]];
    };

    // This is to be consistent with tsserver behavior
    const chains = getReferencesChains(rootCommandLine, rootTsConfig, []).reverse();
    return [...new Set(chains.flatMap((chain) => chain.toReversed()))];
  }

  /**
   * Best-effort static filter of `commandLine.fileNames` to the files this manager assigns to
   * `tsconfig` for dev-mode background sweeps, following {@link findMatchTSConfig}'s discovery,
   * sorting, and project-reference precedence without instantiating TypeScript programs for nested
   * or sibling tsconfigs (important in monorepos like Chromatic where a broad root tsconfig
   * overlaps package tsconfigs). Any edge-case mismatch is harmless: omitted stories extract lazily
   * on click.
   */
  private computeOwnedFileNames(tsconfig: string, commandLine: ProjectCommandLine): string[] {
    const target = slash(tsconfig);
    if (
      this.docgenTsconfig &&
      target === this.docgenTsconfig &&
      !commandLine.projectReferences?.length
    ) {
      return commandLine.fileNames;
    }

    const parsedCache = new Map<
      string,
      { commandLine: ProjectCommandLine; fileSet: Set<string> } | null
    >();
    parsedCache.set(target, {
      commandLine,
      fileSet: new Set(commandLine.fileNames.map(slash)),
    });

    const getParsed = (cfg: string) => {
      const normalized = slash(cfg);
      if (parsedCache.has(normalized)) {
        return parsedCache.get(normalized)!;
      }
      const existing = this.configProjects.get(normalized)?.getCommandLine();
      if (existing) {
        const entry = { commandLine: existing, fileSet: new Set(existing.fileNames.map(slash)) };
        parsedCache.set(normalized, entry);
        return entry;
      }
      try {
        const parsed = this.factory.parseCommandLine(normalized);
        const entry = { commandLine: parsed, fileSet: new Set(parsed.fileNames.map(slash)) };
        parsedCache.set(normalized, entry);
        return entry;
      } catch {
        parsedCache.set(normalized, null);
        return null;
      }
    };

    const refOrderCache = new Map<string, string[]>();
    const getRefOrder = (rootCfg: string): string[] => {
      let order = refOrderCache.get(rootCfg);
      if (!order) {
        order = this.getReferenceOrder(rootCfg, (cfg) => getParsed(cfg)?.commandLine);
        refOrderCache.set(rootCfg, order);
      }
      return order;
    };

    const rootsAboveDirCache = new Map<string, string[]>();
    const findRootsAboveDir = (dir: string): string[] => {
      const cached = rootsAboveDirCache.get(dir);
      if (cached) {
        return cached;
      }
      const found: string[] = [];
      for (const tsConfigName of rootTsConfigNames) {
        const candidate = join(dir, tsConfigName);
        if (this.typescript.sys.fileExists(candidate)) {
          found.push(candidate);
        }
      }
      const parent = dirname(dir);
      const result = parent === dir ? found : [...found, ...findRootsAboveDir(parent)];
      rootsAboveDirCache.set(dir, result);
      return result;
    };

    // Every file in the same directory has the exact same `sortTSConfigs` order, so cache the
    // tsconfigs that outrank `target` once per directory.
    const higherPriorityByDir = new Map<string, string[]>();
    const getHigherPriorityTsconfigs = (dir: string, sampleFile: string): string[] => {
      let higher = higherPriorityByDir.get(dir);
      if (higher) {
        return higher;
      }
      const roots = this.docgenTsconfig
        ? [this.docgenTsconfig]
        : [...new Set([...this.rootTsConfigs, ...findRootsAboveDir(dir)])].sort((a, b) =>
            sortTSConfigs(sampleFile, a, b)
          );

      const seen = new Set<string>();
      higher = [];
      for (const rootCfg of roots) {
        if (rootCfg === target && !commandLine.projectReferences?.length) {
          break;
        }
        for (const candidate of getRefOrder(rootCfg)) {
          if (seen.has(candidate)) {
            continue;
          }
          seen.add(candidate);
          if (candidate === target) {
            higherPriorityByDir.set(dir, higher);
            return higher;
          }
          higher.push(candidate);
        }
      }
      higherPriorityByDir.set(dir, higher);
      return higher;
    };

    return commandLine.fileNames.filter((rawFile) => {
      const fileName = slash(rawFile);
      const dir = dirname(fileName);
      for (const other of getHigherPriorityTsconfigs(dir, fileName)) {
        if (getParsed(other)?.fileSet.has(fileName)) {
          return false;
        }
      }
      return true;
    });
  }

  /** The files a docs request reads besides its component: the story that asks and the preview. */
  protected requestFiles(storyPath?: string): string[] {
    return [...(storyPath ? [slash(storyPath)] : []), ...this.previewFiles];
  }

  // ---------------------------------------------------------------------------
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L236-L256
  // ---------------------------------------------------------------------------

  private getOrCreateConfiguredProject(tsconfig: string): P | null {
    tsconfig = slash(tsconfig);
    let project = this.configProjects.get(tsconfig);
    if (!project) {
      try {
        const configChain = [
          ...new Set([tsconfig, ...getTsconfigExtendsChain(tsconfig).map(slash)]),
        ].map((file) => ({ path: file, mtime: mtimeOf(file) }));
        const getCommandLine = () => {
          const commandLine = this.factory.parseCommandLine(tsconfig);
          let ownedFileNames: string[] | undefined;
          let ownedGeneration = -1;
          return {
            ...commandLine,
            rootFileNames: this.rootsOf(commandLine.fileNames),
            getOwnedFileNames: () => {
              if (!ownedFileNames || ownedGeneration !== this.configGeneration) {
                ownedGeneration = this.configGeneration;
                ownedFileNames = this.computeOwnedFileNames(tsconfig, commandLine);
              }
              return ownedFileNames;
            },
          };
        };
        project = this.factory.createConfiguredProject(getCommandLine(), tsconfig, getCommandLine);
        this.configProjects.set(tsconfig, project);
        this.configMtimes.set(tsconfig, configChain);

        // Auto-watch the project's directories if watching is active.
        // This covers projects discovered after initial startWatching().
        if (this.watching) {
          this.watchDirectory(path.dirname(tsconfig));
          this.watchProgramSourceDirs(project);
        }
      } catch (err) {
        logger.debug(`[component-meta] Failed to parse tsconfig ${tsconfig}: ${err}`);
        return null;
      }
    }
    return project;
  }

  // A request compares each tsconfig and its `extends` chain with the disk, like the files it
  // reads, so an edited or deleted config (or inherited base config) reloads the project without a
  // watcher.
  private dropChangedConfigs(): void {
    for (const tsconfig of this.configProjects.keys()) {
      const chain = this.configMtimes.get(tsconfig) ?? [];
      if (chain.some(({ path: file, mtime }) => mtimeOf(file) !== mtime)) {
        this.onConfigChanged(tsconfig, mtimeOf(tsconfig) === undefined ? 'deleted' : 'changed');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L258-L284
  // ---------------------------------------------------------------------------

  private getOrCreateInferredProject(fileName: string): P {
    if (!this.inferredProject) {
      this.inferredProject = this.factory.createInferredProject();
    }

    this.inferredProject.ensureFiles([fileName, ...this.previewFiles]);

    return this.inferredProject;
  }

  // ---------------------------------------------------------------------------
  // File events
  // ---------------------------------------------------------------------------

  /**
   * Broadcast file changes to all projects. Each project selectively bumps projectVersion.
   *
   * Adapted from:
   * https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/kit/lib/createChecker.ts#L409-L432
   */
  onFilesChanged(changes: FileChange[]) {
    for (const project of this.configProjects.values()) {
      project.onFilesChanged(changes);
    }
    this.inferredProject?.onFilesChanged(changes);
  }

  /**
   * Adapted from:
   * https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L43-L68
   */
  onConfigChanged(configPath: string, type: 'created' | 'changed' | 'deleted') {
    configPath = slash(configPath);
    if (type === 'created') {
      if (configPath !== this.docgenTsconfig) {
        this.rootTsConfigs.add(configPath);
      }
    } else if ((type === 'changed' || type === 'deleted') && this.configProjects.has(configPath)) {
      if (type === 'deleted') {
        this.rootTsConfigs.delete(configPath);
      }
      const project = this.configProjects.get(configPath);
      this.configProjects.delete(configPath);
      this.configMtimes.delete(configPath);
      project?.dispose();
    }
    // Clear searchedDirs so findMatchTSConfig re-scans directories.
    // Without this, new tsconfigs in previously-scanned dirs would be invisible.
    this.configGeneration += 1;
    this.searchedDirs.clear();
    this.referencedTsConfigs.clear();
  }

  // ---------------------------------------------------------------------------
  // Our own file watching layer (no Volar equivalent — we're standalone)
  // ---------------------------------------------------------------------------

  /**
   * Start docgen's own file watcher, where that is cheap: see {@link watchingIsCheap}. Without it,
   * every request still compares the files it imports and its tsconfig with the disk. The watcher
   * updates the program before the next request, and notices a created tsconfig and a file only its
   * `include` reaches.
   * `always` is for a renderer that needs the watcher to see created files, and for the tests of the
   * watcher.
   */
  startWatching({ always = false } = {}): void {
    if (this.watching || !(always || watchingIsCheap())) {
      return;
    }
    this.watching = true;

    // Retroactively create watchers for projects that were created before
    // watching was enabled (the first manifest request creates projects
    // eagerly, but startWatching() is only called once the manager is ready).
    for (const tsconfig of this.configProjects.keys()) {
      this.watchDirectory(path.dirname(tsconfig));
    }

    // Also watch directories containing source files resolved by the TS program.
    // This covers files reached via path aliases (e.g. monorepos where stories
    // live in apps/storybook/ but components live in packages/ui/).
    this.watchProgramSourceDirs();
  }

  /**
   * Watch directories that contain source files from all TS programs, and the files their tsconfigs
   * include. This covers monorepo setups where stories import components via path aliases (e.g.
   * apps/storybook/ imports from packages/ui/ via tsconfig paths), and a folder a tsconfig includes
   * that its program does not reach yet, because no story there exists.
   */
  private watchProgramSourceDirs(singleProject?: P): void {
    const dirs = new Set<string>();
    const projects = singleProject
      ? [singleProject]
      : [...this.configProjects.values(), ...(this.inferredProject ? [this.inferredProject] : [])];
    for (const project of projects) {
      const included = project.getCommandLine().fileNames.filter((file) => !isInNodeModules(file));
      for (const filePath of [...project.getSourceFilePaths(), ...included]) {
        dirs.add(path.dirname(filePath));
      }
    }

    // Walk up from each source file dir to find package roots (package.json or tsconfig.json).
    // This avoids creating hundreds of individual watchers for each subdirectory.
    const roots = new Set<string>();
    for (const dir of dirs) {
      let candidate = dir;
      while (candidate !== path.dirname(candidate)) {
        // If already covered by an existing watcher, skip
        const normalized = slash(candidate);
        let alreadyWatched = false;
        for (const watched of this.watchersByDir.keys()) {
          if (normalized === watched || normalized.startsWith(watched + '/')) {
            alreadyWatched = true;
            break;
          }
        }
        if (alreadyWatched) {
          break;
        }

        // Use package root as watch boundary
        if (
          this.typescript.sys.fileExists(path.join(candidate, 'package.json')) ||
          this.typescript.sys.fileExists(path.join(candidate, 'tsconfig.json'))
        ) {
          roots.add(candidate);
          break;
        }
        candidate = path.dirname(candidate);
      }
    }

    for (const root of roots) {
      this.watchDirectory(root);
    }
  }

  private watchDirectory(dir: string): void {
    if (!this.watching) {
      return;
    }

    const normalized = slash(dir);

    for (const watched of this.watchersByDir.keys()) {
      // Already covered by an existing broader watcher
      if (normalized === watched || normalized.startsWith(watched + '/')) {
        return;
      }
    }

    // Close and remove narrower watchers that this broader directory subsumes.
    // The new recursive watcher covers them, so keeping both wastes file descriptors
    // and produces duplicate events.
    for (const [watched, watcher] of this.watchersByDir) {
      if (watched.startsWith(normalized + '/')) {
        watcher.close();
        this.watchersByDir.delete(watched);
      }
    }

    try {
      const watcher = watch(dir, { recursive: true, ...IGNORED }, (eventType, filename) => {
        if (!filename) {
          return;
        }
        const filePath = slash(path.resolve(dir, filename));

        if (filePath.includes('/node_modules/') || filePath.includes('/.git/')) {
          return;
        }

        const existing = this.pendingEvents.get(filePath);
        if (existing) {
          clearTimeout(existing.timeout);
        }
        // Windows reports writing a new file as `rename` (FILE_ACTION_ADDED) followed by `change`
        // (FILE_ACTION_MODIFIED). A `rename` anywhere in the burst must survive, or the file is
        // treated as an edit and projects never see it was created.
        // https://learn.microsoft.com/en-us/dotnet/api/system.io.filesystemwatcher.created#remarks
        // https://github.com/libuv/libuv/blob/v1.51.0/src/win/fs-event.c#L540-L548
        const renamed = eventType === 'rename' || (existing?.renamed ?? false);

        this.pendingEvents.set(filePath, {
          renamed,
          timeout: setTimeout(() => {
            this.pendingEvents.delete(filePath);

            // A file event that fails, such as one for a tsconfig that is gone, must not take the
            // worker down: the next request compares what it reads with the disk anyway.
            try {
              if (renamed) {
                this.handleFileEvent(filePath, existsSync(filePath) ? 'created' : 'deleted');
              } else {
                this.handleFileEvent(filePath, 'changed');
              }
            } catch (err) {
              logger.debug(`[component-meta] The file event for ${filePath} failed: ${err}`);
            }
          }, 50),
        });
      });
      watcher.unref();
      this.watchersByDir.set(normalized, watcher);
    } catch (err) {
      logger.debug(`[component-meta] Failed to watch directory ${normalized}: ${err}`);
    }
  }

  stopWatching(): void {
    for (const { timeout } of this.pendingEvents.values()) {
      clearTimeout(timeout);
    }
    this.pendingEvents.clear();
    for (const watcher of this.watchersByDir.values()) {
      watcher.close();
    }
    this.watchersByDir.clear();
    this.watching = false;
  }

  /**
   * Map raw fs.watch events to LSP-style FileChangeType before broadcasting.
   *
   * Fs.watch reports atomic saves (sed -i, editors) as `rename` → we classify as `created` (file
   * exists after rename). But an IDE/LSP would report an atomic save of an _existing_ file as
   * `Changed`, not `Created`.
   *
   * We reclassify here so that onFilesChanged stays 1:1 with Volar Kit.
   */
  private handleFileEvent(filePath: string, type: 'created' | 'changed' | 'deleted') {
    // Reclassify: atomic save of tracked file → 'changed' (LSP Changed)
    if (type === 'created') {
      for (const project of this.configProjects.values()) {
        if (project.hasSourceFile(filePath)) {
          type = 'changed';
          break;
        }
      }
      if (type === 'created' && this.inferredProject?.hasSourceFile(filePath)) {
        type = 'changed';
      }
    }

    const basename = path.basename(filePath);
    if (slash(filePath) === this.docgenTsconfig) {
      // An editor that saves by rename reports an existing file as created.
      this.onConfigChanged(
        filePath,
        type === 'created' && this.configProjects.has(this.docgenTsconfig) ? 'changed' : type
      );
      return;
    }
    if (rootTsConfigNames.includes(basename)) {
      this.onConfigChanged(filePath, type);
      return;
    }

    this.onFilesChanged([{ filePath, type }]);
  }

  dispose() {
    this.stopWatching();
    for (const project of this.configProjects.values()) {
      project.dispose();
    }
    this.inferredProject?.dispose();
    this.configProjects.clear();
    this.configMtimes.clear();
    this.inferredProject = undefined;
    this.factory.dispose?.();
    this.searchedDirs.clear();
    this.rootTsConfigs.clear();
    this.referencedTsConfigs.clear();
  }
}

const mtimeOf = (fileName: string) => statSync(fileName, { throwIfNoEntry: false })?.mtimeMs;

// `fs.watch` leaves these folders out since Node 24.14. `@types/node` does not know the option yet.
const IGNORED = { ignore: ['**/node_modules/**', '**/.git/**'] } as object;

/**
 * On Linux, a recursive watcher walks every folder it watches. That is cheap only when `fs.watch`
 * can leave `node_modules` out, which Node 24.14 and Node 26 can. In this repository, with 20,000
 * folders, the watcher costs 322 MB and 1.7 s on Node 22, and 117 MB and 0.3 s on Node 24.14. Node
 * 25 can since 25.5, but that line has ended, so it counts as not cheap.
 */
export function watchingIsCheap(
  platform: string = process.platform,
  nodeVersion: string = process.versions.node
): boolean {
  const [major, minor] = nodeVersion.split('.').map(Number);
  return platform !== 'linux' || major >= 26 || (major === 24 && minor >= 14);
}

/**
 * With `'auto'`, the default, a program is built from its tsconfig's story files and its declaration
 * files outside node_modules. Story files are what the `stories` entries match; without entries,
 * files named `*.stories.*` or `*.story.*`.
 */
export function createStoryRootFilter(storyFiles?: StoryFilePatterns) {
  const isStory = storyFiles?.patterns.length
    ? matchStories(storyFiles)
    : (fileName: string) => /[./](stories|story)\.([cm]?[jt]sx?|svelte)$/.test(fileName);
  return (fileName: string): boolean =>
    isStory(fileName) || (/\.d\.[cm]?ts$/i.test(fileName) && !isInNodeModules(fileName));
}

function matchStories({ workingDir, patterns }: StoryFilePatterns) {
  const matchers = patterns.map((pattern) => new RegExp(pattern));
  return (fileName: string) => {
    const importPath = posix(normalizeStoryPath(relative(workingDir, fileName)));
    return matchers.some((matcher) => matcher.test(importPath));
  };
}

// Adapted from:
// https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L365-L385
export function sortTSConfigs(file: string, a: string, b: string) {
  const inA = isFileInDir(file, path.dirname(a));
  const inB = isFileInDir(file, path.dirname(b));

  if (inA !== inB) {
    const aWeight = inA ? 1 : 0;
    const bWeight = inB ? 1 : 0;
    return bWeight - aWeight;
  }

  const aLength = a.split('/').length;
  const bLength = b.split('/').length;

  if (aLength === bLength) {
    const aWeight = path.basename(a) === 'tsconfig.json' ? 1 : 0;
    const bWeight = path.basename(b) === 'tsconfig.json' ? 1 : 0;
    return bWeight - aWeight;
  }

  return bLength - aLength;
}

// Adapted from:
// https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L387-L390
export function isFileInDir(fileName: string, dir: string) {
  const relative = path.relative(dir, fileName);
  return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}
