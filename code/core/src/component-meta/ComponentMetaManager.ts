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

import { type FSWatcher, existsSync, watch } from 'fs';
import * as path from 'path';
import { dedent } from 'ts-dedent';
import * as v8 from 'v8';

import { slash } from '../shared/utils/paths.ts';
import { DOCGEN_TSCONFIG_STORIES_ONLY, createDocgenRootSelector } from './docgen-root-files.ts';
import type {
  ComponentMetaFileSystem,
  ComponentMetaProjectBase,
  ComponentMetaProjectFactory,
  FileChange,
  ProjectCommandLine,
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
  private inferredProject: P | undefined;
  private rootTsConfigs = new Set<string>();
  private searchedDirs = new Set<string>();
  private referencedTsConfigs = new Map<string, string[]>();
  // Command lines of tsconfigs without a project, parsed to tell which project owns a file.
  private parsedCommandLines = new Map<string, CL | null>();
  // Reference chains read by ownership checks, apart from routing's: routing builds its chains
  // through projects, and must not reuse one that skipped creating them.
  private ownerReferencedTsConfigs = new Map<string, string[]>();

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
  private readonly rootOnStories: boolean = false;

  /**
   * `recycleHeapPressureRatio` is the fraction of the V8 heap limit at which the shared program(s) are
   * recycled (see {@link RECYCLE_HEAP_PRESSURE_RATIO}). Exposed for tuning and for the memory
   * regression gate, which passes `Infinity` to disable recycling and assert the OOM still happens
   * without the fix. Defaults to {@link RECYCLE_HEAP_PRESSURE_RATIO}.
   *
   * `docgenTsconfig` is the absolute path of `typescript.docgenTsconfig`. It replaces the closest
   * root tsconfig for every file. {@link DOCGEN_TSCONFIG_STORIES_ONLY} keeps the closest tsconfig
   * and roots each program on the stories, where the factory supports it.
   */
  constructor(
    // Structural host rather than `typeof ts`: naming the `typescript` package here would couple
    // every consumer to core's copy of it (see the rationale on ComponentMetaFileSystem). Callers
    // pass their own `typescript` module, which satisfies the shape via `ts.sys`.
    private typescript: ComponentMetaFileSystem,
    private factory: ComponentMetaProjectFactory<P, CL>,
    {
      recycleHeapPressureRatio = RECYCLE_HEAP_PRESSURE_RATIO,
      docgenTsconfig,
    }: { recycleHeapPressureRatio?: number; docgenTsconfig?: string } = {}
  ) {
    this.heapRecycleThresholdBytes = Math.floor(
      v8.getHeapStatistics().heap_size_limit * recycleHeapPressureRatio
    );
    if (docgenTsconfig === DOCGEN_TSCONFIG_STORIES_ONLY) {
      if (factory.rootsOnStories === true) {
        this.rootOnStories = true;
      } else {
        once.warn(
          `Docgen ignores \`typescript.docgenTsconfig: '${DOCGEN_TSCONFIG_STORIES_ONLY}'\` and uses the closest tsconfig: ${factory.rootsOnStories ?? 'this renderer does not support it.'}`
        );
      }
      docgenTsconfig = undefined;
    }
    this.docgenTsconfig = docgenTsconfig && slash(docgenTsconfig);
  }

  // ---------------------------------------------------------------------------
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L70-L79
  // ---------------------------------------------------------------------------

  getProjectForFile(fileName: string): P {
    const tsconfig = this.findMatchTSConfig(fileName);
    if (tsconfig) {
      // Adapted from:
      // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L71-L77
      // Always go through getOrCreateConfiguredProject — never raw map lookup.
      return (
        this.getOrCreateConfiguredProject(tsconfig) ?? this.getOrCreateInferredProject(fileName)
      );
    }
    return this.getOrCreateInferredProject(fileName);
  }

  /**
   * Group the files of a batch by the project that extracts them: the project of each group's
   * `projectFile`.
   *
   * A file goes to the project that extracts it, which is not always the project it belongs to: a
   * component can live under another tsconfig than the story that imports it.
   */
  groupFilesByProject(groups: { projectFile: string; files: string[] }[]): Map<P, string[]> {
    const groupsByProjectFile = Map.groupBy(groups, (g) => g.projectFile);
    this.discoverTsConfigsAbove(groupsByProjectFile.keys());
    const filesByProject = new Map<P, Set<string>>();
    for (const [projectFile, projectFileGroups] of groupsByProjectFile) {
      const project = this.getProjectForFile(projectFile);
      const files = filesByProject.get(project) ?? new Set<string>();
      filesByProject.set(project, files);
      for (const group of projectFileGroups) {
        group.files.forEach((file) => files.add(file));
      }
    }
    return new Map(Array.from(filesByProject, ([project, files]) => [project, [...files]]));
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

  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L104-L118
  private discoverRootTsConfigs(fileName: string): void {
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
  }

  // Whether the first tsconfig that lists the file, in the order findMatchTSConfig searches, is
  // `tsconfig`. Unlike routing it also reads tsconfigs that have no project yet, so a story it gets
  // wrong joins its program when it is asked for. It builds no program.
  private ownsByInclude(
    tsconfig: string,
    filePath: string,
    commandLineOf: (tsconfig: string) => ProjectCommandLine | null | undefined
  ): boolean {
    const fileName = slash(filePath);
    this.discoverRootTsConfigs(fileName);
    const owner = this.findTSConfig(
      fileName,
      (candidate) => !!commandLineOf(candidate)?.fileNames.includes(fileName),
      { commandLineOf }
    );
    return owner === tsconfig;
  }

  private commandLineOf(tsconfig: string): ProjectCommandLine | null {
    const project = this.configProjects.get(tsconfig);
    if (project) {
      return project.getCommandLine();
    }
    if (!this.parsedCommandLines.has(tsconfig)) {
      try {
        this.parsedCommandLines.set(tsconfig, this.factory.parseCommandLine(tsconfig));
      } catch {
        this.parsedCommandLines.set(tsconfig, null);
      }
    }
    return this.parsedCommandLines.get(tsconfig) ?? null;
  }

  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L160-L188
  private findTSConfig(
    fileName: string,
    match: (tsconfig: string) => boolean,
    {
      withProjectOnly = false,
      commandLineOf = (tsconfig) => this.commandLineOf(tsconfig),
      roots = [...this.rootTsConfigs].sort((a, b) => sortTSConfigs(fileName, a, b)),
    }: {
      withProjectOnly?: boolean;
      commandLineOf?: (tsconfig: string) => ProjectCommandLine | null | undefined;
      roots?: string[];
    } = {}
  ): string | null {
    const checked = new Set<string>();

    for (const rootTsConfig of roots) {
      if (withProjectOnly && !this.configProjects.has(rootTsConfig)) {
        continue;
      }
      const cache = withProjectOnly ? this.referencedTsConfigs : this.ownerReferencedTsConfigs;
      let referenced = cache.get(rootTsConfig);
      if (!referenced) {
        const commandLine = commandLineOf(rootTsConfig);
        if (!commandLine) {
          continue;
        }
        // This is to be consistent with tsserver behavior
        const chains = this.getReferencesChains(
          commandLine,
          rootTsConfig,
          [],
          commandLineOf
        ).reverse();
        referenced = [...new Set(chains.flatMap((chain) => chain.toReversed()))];
        cache.set(rootTsConfig, referenced);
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

    return null;
  }

  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L189-L229
  private getReferencesChains(
    commandLine: ProjectCommandLine,
    tsConfig: string,
    before: string[],
    getCommandLine: (tsConfig: string) => ProjectCommandLine | null | undefined
  ): string[][] {
    if (commandLine.projectReferences?.length) {
      const newChains: string[][] = [];

      for (const projectReference of commandLine.projectReferences) {
        let tsConfigPath = slash(projectReference.path);

        // fix https://github.com/johnsoncodehk/volar/issues/712
        if (this.typescript.sys.directoryExists(tsConfigPath)) {
          const newTsConfigPath = path.join(tsConfigPath, 'tsconfig.json');
          const newJsConfigPath = path.join(tsConfigPath, 'jsconfig.json');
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
            for (const chain of this.getReferencesChains(
              referenceCommandLine,
              tsConfigPath,
              [...before, tsConfig],
              getCommandLine
            )) {
              newChains.push(chain);
            }
          }
        }
      }

      return newChains;
    } else {
      return [[...before, tsConfig]];
    }
  }

  private findMatchTSConfig(filePath: string): string | null {
    const fileName = slash(filePath);
    this.discoverRootTsConfigs(fileName);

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
      return this.findTSConfig(
        fileName,
        (tsconfig) => !!this.configProjects.get(tsconfig)?.hasSourceFile(fileName),
        { withProjectOnly: true, roots, commandLineOf: getCommandLine }
      );
    };

    // Adapted from:
    // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L149-L158
    const findDirectIncludeTsconfig = (roots?: string[]) => {
      return this.findTSConfig(
        fileName,
        (tsconfig) => {
          const commandLine = getCommandLine(tsconfig);
          const fileNames = new Set(commandLine?.fileNames ?? []);
          return fileNames.has(fileName);
        },
        { withProjectOnly: true, roots, commandLineOf: getCommandLine }
      );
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

  // ---------------------------------------------------------------------------
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L236-L256
  // ---------------------------------------------------------------------------

  private getOrCreateConfiguredProject(tsconfig: string): P | null {
    tsconfig = slash(tsconfig);
    let project = this.configProjects.get(tsconfig);
    if (!project) {
      try {
        const getCommandLine = () => this.factory.parseCommandLine(tsconfig);
        const commandLine = getCommandLine();
        const configFile = tsconfig;
        // Until the project exists, its own command line is the one it was built from.
        const ownCommandLine = (candidate: string) =>
          candidate === configFile && !this.configProjects.has(configFile)
            ? commandLine
            : this.commandLineOf(candidate);
        project = this.factory.createConfiguredProject(
          commandLine,
          tsconfig,
          getCommandLine,
          this.rootOnStories
            ? createDocgenRootSelector({
                ownsFile: (fileName) => this.ownsByInclude(configFile, fileName, ownCommandLine),
                readFile: (fileName) => this.typescript.sys.readFile?.(fileName),
              })
            : undefined
        );
        this.parsedCommandLines.delete(tsconfig);
        this.configProjects.set(tsconfig, project);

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

  // ---------------------------------------------------------------------------
  // Adapted from:
  // https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L258-L284
  // ---------------------------------------------------------------------------

  private getOrCreateInferredProject(fileName: string): P {
    if (!this.inferredProject) {
      this.inferredProject = this.factory.createInferredProject();
    }

    this.inferredProject.ensureFiles([fileName]);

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
    // A file that appears or goes away can change a tsconfig's include list, and an edit of a
    // tsconfig with another name than `tsconfig.json` arrives here too.
    if (changes.some(({ type, filePath }) => type !== 'changed' || filePath.endsWith('.json'))) {
      this.parsedCommandLines.clear();
      this.ownerReferencedTsConfigs.clear();
    }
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
      project?.dispose();
    }
    // Clear searchedDirs so findMatchTSConfig re-scans directories.
    // Without this, new tsconfigs in previously-scanned dirs would be invisible.
    this.searchedDirs.clear();
    this.referencedTsConfigs.clear();
    this.parsedCommandLines.clear();
    this.ownerReferencedTsConfigs.clear();
    // Which tsconfig owns a story can change, so the projects that stay pick their roots again.
    for (const project of this.configProjects.values()) {
      project.onTsconfigChanged?.();
    }
  }

  // ---------------------------------------------------------------------------
  // Our own file watching layer (no Volar equivalent — we're standalone)
  // ---------------------------------------------------------------------------

  startWatching(): void {
    if (this.watching) {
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
   * Watch directories that contain source files from all TS programs. This covers monorepo setups
   * where stories import components via path aliases (e.g. apps/storybook/ imports from
   * packages/ui/ via tsconfig paths).
   */
  private watchProgramSourceDirs(singleProject?: P): void {
    const dirs = new Set<string>();

    if (singleProject) {
      for (const filePath of singleProject.getSourceFilePaths()) {
        dirs.add(path.dirname(filePath));
      }
    } else {
      for (const project of this.configProjects.values()) {
        for (const filePath of project.getSourceFilePaths()) {
          dirs.add(path.dirname(filePath));
        }
      }
      if (this.inferredProject) {
        for (const filePath of this.inferredProject.getSourceFilePaths()) {
          dirs.add(path.dirname(filePath));
        }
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
      const watcher = watch(dir, { recursive: true }, (eventType, filename) => {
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

            if (renamed) {
              if (existsSync(filePath)) {
                this.handleFileEvent(filePath, 'created');
              } else {
                this.handleFileEvent(filePath, 'deleted');
              }
            } else {
              this.handleFileEvent(filePath, 'changed');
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
        if (
          project.hasSourceFile(filePath) ||
          (project.rootsOnStories && project.getCommandLine().fileNames.includes(slash(filePath)))
        ) {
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
    this.inferredProject = undefined;
    this.factory.dispose?.();
    this.searchedDirs.clear();
    this.rootTsConfigs.clear();
    this.referencedTsConfigs.clear();
    this.parsedCommandLines.clear();
    this.ownerReferencedTsConfigs.clear();
  }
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
