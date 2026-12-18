import { statSync } from 'node:fs';

import { slash } from 'storybook/internal/common';
import {
  ComponentMetaManager,
  type ComponentMetaProjectBase,
  type DocgenProgramOptions,
  type FileChange,
  type ProjectCommandLine,
  filterSourceFilePaths,
} from 'storybook/internal/component-meta';

import {
  SvelteContentMapperFailedError,
  SvelteContentMapperMissingError,
} from 'storybook/internal/server-errors';

import type ts from 'typescript';
import {
  type ComparedFiles,
  type ComponentMetaBackend,
  type DocgenTypeScript,
  type LoadedDocgenTypeScript,
  NativeProject,
  type RefreshHost,
  createCompilerDocgenTypeScript,
  createComponentMetaBackend,
  createNativeBackend,
  refreshImports,
} from '@storybook/component-meta-typescript';

import {
  type Docgen,
  type DocgenOptions,
  extractDocgen,
  findRenderFunction,
} from '../svelte2tsx/extract-docgen.ts';
import {
  type DocgenCache,
  FORCED_OPTIONS,
  type SvelteCommandLine as ParsedSvelteCommandLine,
  assertCompilerApi,
  createDocgenCache,
  createDocgenProgram,
  diskFileName,
  inferredCommandLine,
  parseSvelteConfig,
  shimFileName,
  svelteFileExists,
  virtualFileName,
} from '../svelte2tsx/generate-docgen.ts';

type SvelteCommandLine = ParsedSvelteCommandLine &
  Pick<ProjectCommandLine, 'rootFileNames' | 'getOwnedFileNames'>;

export class SvelteDocgenProject implements ComponentMetaProjectBase {
  private program: ts.Program | undefined;
  private stale = true;
  private rootsStale = false;
  // A created or deleted file can satisfy, or break, an import the old program failed to resolve.
  private resolutionsStale = false;
  // Requested components the config does not include.
  private extraRoots: string[] = [];
  private commandLine: SvelteCommandLine;
  private readonly typescript: typeof ts;
  private readonly docgenTypeScript: DocgenTypeScript;
  private readonly cache: DocgenCache;
  private readonly getCommandLineFn?: () => SvelteCommandLine;
  readonly configFileName?: string;
  private readonly refreshHost: RefreshHost;

  constructor(
    typescript: typeof ts,
    commandLine: SvelteCommandLine,
    cache: DocgenCache,
    getCommandLineFn?: () => SvelteCommandLine,
    configFileName?: string
  ) {
    this.typescript = typescript;
    this.commandLine = commandLine;
    this.docgenTypeScript = createCompilerDocgenTypeScript(typescript);
    this.cache = cache;
    this.getCommandLineFn = getCommandLineFn;
    this.configFileName = configFileName;
    this.refreshHost = this.createRefreshHost();
  }

  // The inferred project has no `rootFileNames`: it is built from the shim and requested files.
  private rootNames(): string[] {
    const { rootFileNames = [] } = this.commandLine;
    return [...rootFileNames.map(virtualFileName), shimFileName(true)];
  }

  // Re-read after a file is created or deleted, because the component-meta manager matches files
  // against it.
  getCommandLine(): SvelteCommandLine {
    if (this.rootsStale && this.getCommandLineFn) {
      this.commandLine = this.getCommandLineFn();
      const rootNames = this.rootNames();
      this.extraRoots = this.extraRoots.filter((root) => !rootNames.includes(root));
    }
    this.rootsStale = false;
    return this.commandLine;
  }

  hasSourceFile(fileName: string): boolean {
    return !!this.program?.getSourceFile(virtualFileName(slash(fileName)));
  }

  // A file the current program already holds, such as a component a story imports, does not become
  // a root.
  ensureFiles(fileNames: string[]): void {
    const rootNames = this.rootNames();
    const candidates = fileNames
      .map((name) => virtualFileName(slash(name)))
      .filter((fileName) => !rootNames.includes(fileName) && !this.extraRoots.includes(fileName));
    if (candidates.length === 0) {
      return;
    }
    const program = this.getProgram();
    const missing = candidates.filter((fileName) => !program.getSourceFile(fileName));
    if (missing.length === 0) {
      return;
    }
    this.extraRoots.push(...missing);
    this.stale = true;
    if (missing.length > 1) {
      // The files of a call. One that does not compile would fail the program for them all, so
      // they then join at their own extraction, where it fails only its own.
      try {
        this.getProgram();
      } catch {
        this.extraRoots = this.extraRoots.filter((root) => !missing.includes(root));
      }
    }
  }

  onFilesChanged(changes: FileChange[]): void {
    for (const { filePath, type } of changes) {
      if (type !== 'changed') {
        this.rootsStale = true;
        this.resolutionsStale = true;
        this.stale = true;
      } else if (this.hasSourceFile(filePath) || this.program?.getSourceFile(slash(filePath))) {
        this.stale = true;
      }
    }
  }

  getSourceFilePaths(): string[] {
    return filterSourceFilePaths(
      this.getProgram()
        .getSourceFiles()
        .map((sourceFile) => sourceFile.fileName)
    );
  }

  dispose(): void {
    this.program = undefined;
    this.stale = true;
  }

  /** `requestFiles` are the other files the request reads: the story that asks and the preview. */
  docgen(
    componentPath: string,
    options: DocgenOptions,
    requestFiles: string[] = [],
    compared?: ComparedFiles
  ): Docgen {
    const fileName = virtualFileName(slash(componentPath));
    this.ensureFiles([componentPath]);
    this.ensureFresh([fileName]);
    // Types can live in any file the component, the story or the preview imports.
    refreshImports(
      this.docgenTypeScript,
      this.refreshHost,
      [fileName, ...requestFiles.map((file) => virtualFileName(slash(file)))],
      compared,
      this
    );
    const program = this.getProgram();
    const sourceFile = program.getSourceFile(fileName);
    return sourceFile
      ? extractDocgen(this.docgenTypeScript, program.getTypeChecker(), sourceFile, options)
      : { props: [] };
  }

  // The cache is shared by the projects, so a file another project read again counts as changed.
  private ensureFresh(fileNames: string[]): boolean {
    for (const fileName of fileNames) {
      const cached = this.cache.filenameToModifiedTime[fileName];
      if (
        cached?.getTime() !== statMtime(diskFileName(fileName)) ||
        this.program?.getSourceFile(fileName) !== this.cache.filenameToSourceFile[fileName]
      ) {
        this.stale = true;
      }
    }
    return this.stale;
  }

  private createRefreshHost(): RefreshHost {
    const refused = new Set<string>();
    return {
      getProgram: () => this.getProgram(),
      ensureFresh: (fileNames) => this.ensureFresh(fileNames),
      resolve: (specifier, file) => {
        const program = this.getProgram();
        const { typescript } = this;
        const resolveWith = (fileExists: (fileName: string) => boolean) =>
          typescript.resolveModuleName(
            specifier.text,
            file.fileName,
            program.getCompilerOptions(),
            // `realpath`: a linked workspace package resolves outside `node_modules`.
            {
              fileExists,
              readFile: typescript.sys.readFile,
              realpath: typescript.sys.realpath,
            },
            undefined,
            undefined,
            program.getModeForUsageLocation(file, specifier)
          ).resolvedModule?.resolvedFileName;

        // First resolve the same way `createDocgenProgram` does so local `.svelte` imports
        // resolve to `.svelte.tsx` instead of being intercepted by the `.d.svelte.ts` fallback.
        const resolved = resolveWith((fileName) => svelteFileExists(fileName, typescript));
        if (resolved) {
          return resolved;
        }

        // TypeScript probes `package.json#exports` `.svelte` targets as `.d.svelte.ts`
        // (`allowArbitraryExtensions`), so recognize their underlying `.svelte` file on disk.
        const fallback = resolveWith(
          (fileName) =>
            typescript.sys.fileExists(fileName) ||
            (fileName.endsWith('.d.svelte.ts') &&
              typescript.sys.fileExists(fileName.replace(/\.d\.svelte\.ts$/, '.svelte')))
        );
        if (fallback?.endsWith('.d.svelte.ts') && !typescript.sys.fileExists(fallback)) {
          // `createDocgenProgram` compiles `.svelte.tsx` / `.svelte.jsx` files, never synthetic
          // `.d.svelte.ts` export stubs; refusing upfront avoids a wasted program rebuild on retry.
          refused.add(fallback);
        }
        return fallback;
      },
      // The old program would keep the import that failed.
      retry: () => {
        this.resolutionsStale = true;
        this.stale = true;
      },
      refused,
      toDiskPath: diskFileName,
      getTrackedMtime: (trackedFile) => this.cache.filenameToModifiedTime[trackedFile]?.getTime(),
      projectInfo: {
        configFileName: this.configFileName,
        getFileNames: () => this.commandLine.fileNames,
        getOwnedFileNames: () =>
          this.commandLine.getOwnedFileNames?.() ?? this.commandLine.fileNames,
      },
    };
  }

  private getProgram(): ts.Program {
    const commandLine = this.getCommandLine();
    if (!this.program || this.stale) {
      this.program = createDocgenProgram(
        [...this.rootNames(), ...this.extraRoots],
        commandLine.options,
        this.cache,
        this.resolutionsStale ? undefined : this.program,
        this.typescript
      );
      this.resolutionsStale = false;
      this.stale = false;
    }
    return this.program;
  }
}

function statMtime(fileName: string): number | undefined {
  try {
    return statSync(fileName).mtime.getTime();
  } catch {
    return undefined;
  }
}

export class NativeSvelteDocgenProject extends NativeProject {
  docgen(
    componentPath: string,
    options: DocgenOptions,
    requestFiles: string[] = [],
    compared?: ComparedFiles
  ): Docgen {
    const fileName = slash(componentPath);
    this.ensureFiles([fileName]);
    this.ensureFresh([fileName]);
    this.refreshImports([fileName, ...requestFiles.map(slash)], compared);
    const sourceFile = this.getSourceFile(fileName);
    if (!sourceFile || !this.getContentMapper(fileName)) {
      throw new SvelteContentMapperMissingError({
        componentPath: fileName,
        tsconfig: this.configFileName,
      });
    }
    // A script with a syntax error still gets a render function, but one without props.
    const diagnostics = this.getSyntacticDiagnostics(fileName);
    if (!findRenderFunction(this.typescript, sourceFile) || diagnostics.length > 0) {
      throw new SvelteContentMapperFailedError({ componentPath: fileName, diagnostics });
    }
    return extractDocgen(this.typescript, this.getChecker(), sourceFile, options);
  }
}

type SvelteProject = SvelteDocgenProject | NativeSvelteDocgenProject;

function createCompilerBackend(
  typescript: typeof ts
): ComponentMetaBackend<SvelteDocgenProject, SvelteCommandLine> {
  assertCompilerApi(typescript);
  const cache = createDocgenCache();
  return {
    fileSystem: typescript,
    factory: {
      parseCommandLine: (tsconfig) => parseSvelteConfig(tsconfig, true, typescript),
      createConfiguredProject: (commandLine, tsconfig, getCommandLine) =>
        new SvelteDocgenProject(typescript, commandLine, cache, getCommandLine, tsconfig),
      createInferredProject: () =>
        new SvelteDocgenProject(typescript, inferredCommandLine(true, typescript), cache),
      recycle: () => Object.assign(cache, createDocgenCache()),
      dispose: () => Object.assign(cache, createDocgenCache()),
    },
  };
}

export class SvelteComponentMetaManager extends ComponentMetaManager<
  SvelteProject,
  ProjectCommandLine
> {
  constructor(typescript: LoadedDocgenTypeScript, options?: DocgenProgramOptions) {
    const { fileSystem, factory } = createComponentMetaBackend(typescript, {
      compiler: createCompilerBackend,
      native: (modules) => {
        // The mapper runs with the TypeScript that Storybook runs, as svelte-check does it.
        process.env.SVELTE_CONTENT_MAPPER_TYPESCRIPT ??= modules.packageDir;
        return createNativeBackend(
          modules,
          NativeSvelteDocgenProject,
          {
            ...FORCED_OPTIONS,
            target: modules.ast.ScriptTarget.Latest,
            module: modules.sync.ModuleKind.ESNext,
            moduleResolution: modules.sync.ModuleResolutionKind.Bundler,
          },
          { packageDir: modules.packageDir, compilerOptionOverrides: FORCED_OPTIONS }
        );
      },
    });
    super(fileSystem, factory, options);
  }

  /**
   * `storyPath` is the story that asks: the files it imports are compared with the disk too, and a
   * component that no tsconfig includes is read with the tsconfig of the story. `compared` is what
   * the call that asks compared already.
   */
  generateDocgen(
    componentPath: string,
    options: DocgenOptions,
    storyPath?: string,
    compared?: ComparedFiles
  ): Docgen {
    const projectFiles: [string, ...string[]] =
      storyPath && storyPath !== componentPath ? [componentPath, storyPath] : [componentPath];
    const docgen = this.projectFor(projectFiles).docgen(
      componentPath,
      options,
      this.requestFiles(storyPath),
      compared
    );
    this.recycleProjectsIfHeapPressured();
    return docgen;
  }

  // The modified time of each file that was looked up again as created.
  private readonly lookedUpAsCreated = new Map<string, number>();

  // A component and story created since their tsconfig was read are in none of the tsconfig file
  // lists, and the watcher may report them late or, when it does not run, never. Reporting them
  // as created, once per save, makes the projects read their tsconfigs again before the inferred
  // project takes the files: it has no `paths`, and on TypeScript 7.1 no content mapper.
  private projectFor(projectFiles: readonly [string, ...string[]]): SvelteProject {
    const project = this.getProjectForFiles(projectFiles);
    if (project.configFileName !== undefined) {
      return project;
    }
    const created = projectFiles.filter((filePath) => {
      const mtime = statMtime(filePath);
      if (mtime === undefined || this.lookedUpAsCreated.get(filePath) === mtime) {
        return false;
      }
      this.lookedUpAsCreated.set(filePath, mtime);
      return true;
    });
    if (created.length === 0) {
      return project;
    }
    this.onFilesChanged(created.map((filePath) => ({ filePath, type: 'created' })));
    return this.getProjectForFiles(projectFiles);
  }
}
