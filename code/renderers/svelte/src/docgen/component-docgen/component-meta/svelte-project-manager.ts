import { statSync } from 'node:fs';

import { slash } from 'storybook/internal/common';
import {
  ComponentMetaManager,
  type ComponentMetaProjectBase,
  type ComponentMetaProjectFactory,
  type FileChange,
  filterSourceFilePaths,
} from 'storybook/internal/component-meta';

import ts from 'typescript';
import {
  type RefreshHost,
  createCompilerDocgenTypeScript,
  refreshImports,
} from '@storybook/component-meta-typescript';

import {
  type Docgen,
  type DocgenCache,
  type DocgenOptions,
  type SvelteCommandLine,
  assertCompilerApi,
  createDocgenCache,
  createDocgenProgram,
  diskFileName,
  extractDocgen,
  inferredCommandLine,
  parseSvelteConfig,
  svelteFileExists,
  virtualFileName,
} from '../svelte2tsx/generate-docgen.ts';

const docgenTypeScript = createCompilerDocgenTypeScript(ts);

// The root set is the config's `.svelte` files plus the svelte2tsx shim, not only the requested ones:
// types a component reads from another component, such as the events it forwards, resolve only when
// that component is part of the program.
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
    getCommandLineFn?: () => SvelteCommandLine
  ) {
    this.commandLine = commandLine;
    this.cache = cache;
    this.getCommandLineFn = getCommandLineFn;
  }

  // Re-read after a file is created or deleted, because the component-meta manager matches files
  // against it.
  getCommandLine(): SvelteCommandLine {
    if (this.rootsStale && this.getCommandLineFn) {
      this.commandLine = this.getCommandLineFn();
      this.extraRoots = this.extraRoots.filter(
        (root) => !this.commandLine.rootNames.includes(root)
      );
    }
    this.rootsStale = false;
    return this.commandLine;
  }

  hasSourceFile(fileName: string): boolean {
    return !!this.program?.getSourceFile(virtualFileName(slash(fileName)));
  }

  ensureFiles(fileNames: string[]): void {
    for (const fileName of fileNames.map((name) => virtualFileName(slash(name)))) {
      if (!this.commandLine.rootNames.includes(fileName) && !this.extraRoots.includes(fileName)) {
        this.extraRoots.push(fileName);
        this.stale = true;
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

  /** `requestFiles` are the other files the request reads: the story that asks. */
  docgen(componentPath: string, options: DocgenOptions, requestFiles: string[] = []): Docgen {
    const fileName = virtualFileName(slash(componentPath));
    this.ensureFiles([componentPath]);
    this.ensureFresh([fileName]);
    // Types can live in any file the component or the story imports.
    refreshImports(docgenTypeScript, this.refreshHost, [
      fileName,
      ...requestFiles.map((file) => virtualFileName(slash(file))),
    ]);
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
      return ts.resolveModuleName(
        specifier.text,
        file.fileName,
        program.getCompilerOptions(),
        // `realpath`: a linked workspace package resolves outside `node_modules`.
        { fileExists: svelteFileExists, readFile: ts.sys.readFile, realpath: ts.sys.realpath },
        undefined,
        undefined,
        program.getModeForUsageLocation(file, specifier)
      ).resolvedModule?.resolvedFileName;
    },
    // The old program would keep the import that failed.
    retry: () => {
      this.resolutionsStale = true;
      this.stale = true;
    },
    refused: new Set(),
  };

  private getProgram(): ts.Program {
    const commandLine = this.getCommandLine();
    if (!this.program || this.stale) {
      this.program = createDocgenProgram(
        [...commandLine.rootNames, ...this.extraRoots],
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
    createConfiguredProject: (commandLine, _tsconfig, getCommandLine) =>
      new SvelteDocgenProject(commandLine, cache, getCommandLine),
    createInferredProject: () => new SvelteDocgenProject(inferredCommandLine(), cache),
    recycle: () => Object.assign(cache, createDocgenCache()),
    dispose: () => Object.assign(cache, createDocgenCache()),
  };
}

export class SvelteComponentMetaManager extends ComponentMetaManager<
  SvelteDocgenProject,
  SvelteCommandLine
> {
  constructor(tsconfig?: string) {
    assertCompilerApi();
    super(ts, createSvelteProjectFactory(createDocgenCache()), {
      docgenTsconfig: tsconfig,
    });
  }

  /** `storyPath` is the story that asks: the files it imports are compared with the disk too. */
  generateDocgen(componentPath: string, options: DocgenOptions, storyPath?: string): Docgen {
    const docgen = this.getProjectForFile(componentPath).docgen(
      componentPath,
      options,
      storyPath ? [storyPath] : []
    );
    this.recycleProjectsIfHeapPressured();
    return docgen;
  }
}
