import { statSync } from 'node:fs';

import { slash } from 'storybook/internal/common';
import {
  ComponentMetaManager,
  type ComponentMetaProjectBase,
  type ComponentMetaProjectFactory,
  type FileChange,
  type ProgramRoots,
  filterSourceFilePaths,
  type StoryFilePatterns,
} from 'storybook/internal/component-meta';

import ts from 'typescript';

import {
  type Docgen,
  type DocgenCache,
  type DocgenOptions,
  type SvelteCommandLine,
  assertCompilerApi,
  createDocgenCache,
  createDocgenProgram,
  extractDocgen,
  inferredCommandLine,
  parseSvelteConfig,
  shimFileName,
  virtualFileName,
} from '../svelte2tsx/generate-docgen.ts';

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
    getCommandLineFn?: () => SvelteCommandLine,
    // Configured projects only; the inferred project is built from the shim and requested files.
    private readonly rootsOf?: ProgramRoots
  ) {
    this.commandLine = commandLine;
    this.cache = cache;
    this.getCommandLineFn = getCommandLineFn;
  }

  private rootNames(): string[] {
    const { fileNames } = this.commandLine;
    return [...(this.rootsOf?.(fileNames) ?? []).map(virtualFileName), shimFileName(true)];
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
    if (missing.length > 0) {
      this.extraRoots.push(...missing);
      this.stale = true;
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

  docgen(componentPath: string, options: DocgenOptions): Docgen {
    this.ensureFiles([componentPath]);
    this.ensureFresh(componentPath);
    const program = this.getProgram();
    return extractDocgen(
      program,
      program.getTypeChecker(),
      virtualFileName(componentPath),
      options
    );
  }

  // Catches a save the watcher has not reported yet: its events arrive debounced.
  private ensureFresh(componentPath: string): void {
    const cached = this.cache.filenameToModifiedTime[virtualFileName(slash(componentPath))];
    if (cached?.getTime() !== statMtime(componentPath)) {
      this.stale = true;
    }
  }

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
    createConfiguredProject: (commandLine, _tsconfig, getCommandLine, rootsOf) =>
      new SvelteDocgenProject(commandLine, cache, getCommandLine, rootsOf),
    createInferredProject: () => new SvelteDocgenProject(inferredCommandLine(), cache),
    recycle: () => Object.assign(cache, createDocgenCache()),
    dispose: () => Object.assign(cache, createDocgenCache()),
  };
}

export class SvelteComponentMetaManager extends ComponentMetaManager<
  SvelteDocgenProject,
  SvelteCommandLine
> {
  constructor(tsconfig?: string, previewFile?: string, storyFiles?: StoryFilePatterns) {
    assertCompilerApi();
    super(ts, createSvelteProjectFactory(createDocgenCache()), {
      docgenTsconfig: tsconfig,
      previewFile,
      storyFiles,
    });
  }

  generateDocgen(componentPath: string, options: DocgenOptions): Docgen {
    const project = this.getProjectForFile(componentPath);
    const docgen = project.docgen(componentPath, options);
    this.watchSourceDirsOf(project);
    this.recycleProjectsIfHeapPressured();
    return docgen;
  }
}
