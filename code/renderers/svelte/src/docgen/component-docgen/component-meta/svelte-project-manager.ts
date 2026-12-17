import { statSync } from 'node:fs';

import { slash } from 'storybook/internal/common';
import {
  ComponentMetaManager,
  type ComponentMetaProjectBase,
  type ComponentMetaProjectFactory,
  type DocgenProgramOptions,
  type FileChange,
  type ProjectCommandLine,
  filterSourceFilePaths,
} from 'storybook/internal/component-meta';

import ts from 'typescript';
import {
  type ComparedFiles,
  type RefreshHost,
  createCompilerDocgenTypeScript,
  refreshImports,
} from '@storybook/component-meta-typescript';

import {
  type Docgen,
  type DocgenCache,
  type DocgenOptions,
  type SvelteCommandLine as ParsedSvelteCommandLine,
  assertCompilerApi,
  createDocgenCache,
  createDocgenProgram,
  diskFileName,
  extractDocgen,
  inferredCommandLine,
  parseSvelteConfig,
  shimFileName,
  svelteFileExists,
  virtualFileName,
} from '../svelte2tsx/generate-docgen.ts';

const docgenTypeScript = createCompilerDocgenTypeScript(ts);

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
  private readonly cache: DocgenCache;
  private readonly getCommandLineFn?: () => SvelteCommandLine;

  constructor(
    commandLine: SvelteCommandLine,
    cache: DocgenCache,
    public readonly configFileName?: string,
    getCommandLineFn?: () => SvelteCommandLine
  ) {
    this.commandLine = commandLine;
    this.cache = cache;
    this.getCommandLineFn = getCommandLineFn;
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
      docgenTypeScript,
      this.refreshHost,
      [fileName, ...requestFiles.map((file) => virtualFileName(slash(file)))],
      compared,
      this
    );
    const program = this.getProgram();
    return extractDocgen(program, program.getTypeChecker(), fileName, options);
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

  private readonly refreshHost: RefreshHost = {
    getProgram: () => this.getProgram(),
    ensureFresh: (fileNames) => this.ensureFresh(fileNames),
    resolve: (specifier, file) => {
      const program = this.getProgram();
      const sourceOfDeclaration = (fileName: string) =>
        fileName.replace(/\.d\.svelte\.ts$/, '.svelte');
      const resolved = ts.resolveModuleName(
        specifier.text,
        file.fileName,
        program.getCompilerOptions(),
        // `realpath`: a linked workspace package resolves outside `node_modules`.
        // TypeScript probes `package.json#exports` `.svelte` targets as `.d.svelte.ts`
        // (`allowArbitraryExtensions`), so recognize their underlying `.svelte` file on disk.
        {
          fileExists: (fileName) =>
            svelteFileExists(fileName) ||
            (fileName.endsWith('.d.svelte.ts') && ts.sys.fileExists(sourceOfDeclaration(fileName))),
          readFile: ts.sys.readFile,
          realpath: ts.sys.realpath,
        },
        undefined,
        undefined,
        program.getModeForUsageLocation(file, specifier)
      ).resolvedModule?.resolvedFileName;
      if (resolved?.endsWith('.d.svelte.ts') && !ts.sys.fileExists(resolved)) {
        // `createDocgenProgram` compiles `.svelte.tsx` / `.svelte.jsx` files, never synthetic
        // `.d.svelte.ts` export stubs; refusing upfront avoids a wasted program rebuild on retry.
        this.refreshHost.refused.add(resolved);
      }
      return resolved;
    },
    // The old program would keep the import that failed.
    retry: () => {
      this.resolutionsStale = true;
      this.stale = true;
    },
    refused: new Set(),
    toDiskPath: diskFileName,
    getTrackedMtime: (trackedFile) => this.cache.filenameToModifiedTime[trackedFile]?.getTime(),
    projectInfo: {
      configFileName: this.configFileName,
      getFileNames: () => this.commandLine.fileNames,
      getOwnedFileNames: () => this.commandLine.getOwnedFileNames?.() ?? this.commandLine.fileNames,
    },
  };

  private getProgram(): ts.Program {
    const commandLine = this.getCommandLine();
    if (!this.program || this.stale) {
      this.program = createDocgenProgram(
        [...this.rootNames(), ...this.extraRoots],
        commandLine.options,
        this.cache,
        this.resolutionsStale ? undefined : this.program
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

function createSvelteProjectFactory(
  cache: DocgenCache
): ComponentMetaProjectFactory<SvelteDocgenProject, SvelteCommandLine> {
  return {
    parseCommandLine: (tsconfig) => parseSvelteConfig(tsconfig),
    createConfiguredProject: (commandLine, tsconfig, getCommandLine) =>
      new SvelteDocgenProject(commandLine, cache, tsconfig, getCommandLine),
    createInferredProject: () => new SvelteDocgenProject(inferredCommandLine(), cache),
    recycle: () => Object.assign(cache, createDocgenCache()),
    dispose: () => Object.assign(cache, createDocgenCache()),
  };
}

export class SvelteComponentMetaManager extends ComponentMetaManager<
  SvelteDocgenProject,
  SvelteCommandLine
> {
  constructor(options?: DocgenProgramOptions) {
    assertCompilerApi();
    super(ts, createSvelteProjectFactory(createDocgenCache()), options);
  }

  /**
   * `storyPath` is the story that asks: the files it imports are compared with the disk too.
   * `compared` is what the call that asks compared already.
   */
  generateDocgen(
    componentPath: string,
    options: DocgenOptions,
    storyPath?: string,
    compared?: ComparedFiles
  ): Docgen {
    const docgen = this.getProjectForFile(componentPath).docgen(
      componentPath,
      options,
      this.requestFiles(storyPath),
      compared
    );
    this.recycleProjectsIfHeapPressured();
    return docgen;
  }
}
