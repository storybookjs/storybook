/**
 * Vue specialization of core's generic `ComponentMetaManager`.
 *
 * The manager contributes what `vue-component-meta` lacks: tsconfig discovery per file,
 * project-reference resolution, multi-project lifecycle, file watching, and heap-pressure
 * recycling. Each matched tsconfig becomes its own checker, so a `create-vue` root config that only
 * holds `references` resolves to the sub-config that actually includes the component — instead of
 * the whole-project `include: ['**\/*']` fallback checker that `createVueComponentMetaChecker` in
 * `./component-meta.ts` still uses for the legacy Vite path.
 *
 * The checker keeps its own snapshot cache internally (unlike React's project, which shares the
 * manager-side mtime cache), so this adapter's job on file events is to push content into the
 * checker via `updateFile`/`deleteFile` rather than to invalidate a shared map.
 *
 * @see https://github.com/vuejs/language-tools/issues/3896 — upstream issue: vue-component-meta
 *   does not resolve tsconfig project references.
 */
import { readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

import { getProjectRoot, isInNodeModules, slash } from 'storybook/internal/common';
import {
  ComponentMetaManager,
  type ComponentMetaProjectBase,
  type ComponentMetaProjectFactory,
  type DocgenProgramOptions,
  type FileChange,
  type ProjectCommandLine,
} from 'storybook/internal/component-meta';

import { createParsedCommandLine, getAllExtensions } from '@vue/language-core';
import type ts from 'typescript';
import { type ComponentMetaChecker, createCheckerByJson } from 'vue-component-meta';
import {
  type ComparedFiles,
  type DocgenTypeScript,
  type RefreshHost,
  createCompilerDocgenTypeScript,
  refreshImports,
} from '@storybook/component-meta-typescript';

import { CHECKER_OPTIONS } from './component-meta.ts';

/**
 * Raw-JSON compiler options for files no discovered tsconfig covers (`createCheckerByJson` parses
 * JSON, so these are tsconfig spellings, not `ts.CompilerOptions` enums). Mirrors the intent of the
 * React inferred project's defaults, with `jsx: preserve` in place of `react-jsx`.
 */
const INFERRED_COMPILER_OPTIONS = {
  strict: true,
  allowJs: true,
  skipLibCheck: true,
  target: 'esnext',
  module: 'esnext',
  moduleResolution: 'bundler',
  jsx: 'preserve',
};

type VueCommandLine = ts.ParsedCommandLine &
  Pick<ProjectCommandLine, 'rootFileNames' | 'getOwnedFileNames'>;

/** One `vue-component-meta` checker per matched tsconfig. */
export class VueComponentMetaProject implements ComponentMetaProjectBase {
  // Modification time of the text the checker holds, per file its programs have held. A file is
  // recorded when it first shows up in a program; one modified while that program was built counts
  // as unknown (NaN), so the next request reads it again.
  private readonly mtimes = new Map<string, number | undefined>();
  private readonly pendingCreatedFiles = new Set<string>();
  private readonly refusedImports = new Set<string>();
  private lastProgram: ts.Program | undefined;

  public checker: ComponentMetaChecker;

  constructor(
    private readonly factory: CheckerFactory,
    private commandLine: VueCommandLine,
    public readonly configFileName: string | undefined,
    private getCommandLineFn?: () => VueCommandLine
  ) {
    this.checker = factory.createChecker(commandLine);
  }

  getCommandLine(): VueCommandLine {
    this.replayPendingCreatedFiles();
    return this.commandLine;
  }

  private replayPendingCreatedFiles(): void {
    if (this.pendingCreatedFiles.size === 0) {
      return;
    }

    const pendingCreatedFiles = [...this.pendingCreatedFiles];
    this.pendingCreatedFiles.clear();

    const commandLine = this.getCommandLineFn?.();
    if (!commandLine) {
      return;
    }

    this.commandLine = commandLine;
    const rootFiles = new Set(commandLine.rootFileNames ?? commandLine.fileNames);
    for (const fileName of pendingCreatedFiles) {
      if (!rootFiles.has(fileName)) {
        continue;
      }
      const text = tryReadFile(fileName);
      if (text !== undefined) {
        this.checker.updateFile(fileName, text);
      }
    }
  }

  hasSourceFile(fileName: string): boolean {
    return !!this.program()?.getSourceFile(slash(fileName));
  }

  private program(): ts.Program | undefined {
    const startedAt = Date.now();
    const program = this.checker.getProgram();
    if (program && program !== this.lastProgram) {
      this.lastProgram = program;
      for (const { fileName } of program.getSourceFiles()) {
        if (!this.mtimes.has(fileName) && !isInNodeModules(fileName)) {
          const mtime = statMtime(fileName);
          this.mtimes.set(fileName, mtime !== undefined && mtime < startedAt ? mtime : NaN);
        }
      }
    }
    return program;
  }

  /** Push files the program does not know yet into the checker (inferred-project inclusion). */
  ensureFiles(fileNames: string[]): void {
    // One program answers for them all: asking again after a file joined builds a new program.
    const program = this.program();
    for (const fileName of new Set(fileNames.map(slash))) {
      if (program?.getSourceFile(fileName)) {
        continue;
      }
      // Stat before read, so that an edit after this is seen as one: the next program may be built
      // only later, and would take the modification time of then for this text.
      const mtime = statMtime(fileName);
      const text = tryReadFile(fileName);
      if (text !== undefined) {
        this.checker.updateFile(fileName, text);
        this.mtimes.set(fileName, mtime);
      }
    }
  }

  // Compares what a docs request reads with the disk: the files `componentPath` and `requestFiles`,
  // the story that asks, import. An edit goes to the checker as text. A deleted file, or an import
  // that failed but finds a file now, needs a new checker: the old one keeps every file it read and
  // every import it could not resolve.
  ensureFresh(componentPath: string, requestFiles: string[] = [], compared?: ComparedFiles): void {
    const { typescript, docgenTypeScript } = this.factory;
    const fileName = slash(componentPath);
    const host: RefreshHost = {
      getProgram: () => this.program(),
      ensureFresh: (closure) => {
        let edited = false;
        for (const file of closure) {
          const mtime = statMtime(file);
          if (mtime === this.mtimes.get(file)) {
            continue;
          }
          const text = tryReadFile(file);
          if (text === undefined) {
            this.recreate(fileName);
            return true;
          }
          this.checker.updateFile(file, text);
          this.mtimes.set(file, mtime);
          edited = true;
        }
        return edited;
      },
      resolve: (specifier, file) => {
        const program = this.program();
        return program && resolveOnDisk(typescript, program, specifier, file);
      },
      // A module the import cannot see counts as missing: the checker keeps the failed lookup.
      inProgram: (name) => {
        const file = this.program()?.getSourceFile(name);
        return !!file && !typescript.isExternalModule(file);
      },
      retry: () => this.recreate(fileName),
      refused: this.refusedImports,
      getTrackedMtime: (trackedFile) => this.mtimes.get(slash(trackedFile)),
      projectInfo: {
        configFileName: this.configFileName,
        getFileNames: () => this.commandLine.fileNames,
        getOwnedFileNames: () =>
          this.commandLine.getOwnedFileNames?.() ?? this.commandLine.fileNames,
      },
    };
    refreshImports(docgenTypeScript, host, [fileName, ...requestFiles.map(slash)], compared, this);
  }

  private recreate(componentPath: string): void {
    this.checker = this.factory.createChecker(this.commandLine);
    this.mtimes.clear();
    this.lastProgram = undefined;
    this.ensureFiles([componentPath]);
  }

  onFilesChanged(changes: FileChange[]): void {
    for (const { filePath, type } of changes) {
      const fileName = slash(filePath);

      if (type === 'deleted') {
        this.pendingCreatedFiles.delete(fileName);
        if (this.hasSourceFile(fileName)) {
          this.checker.deleteFile(fileName);
        }
        continue;
      }

      if (type === 'changed') {
        // Only refresh files this program actually holds — bumping the checker's projectVersion
        // for unrelated files would rebuild the program for nothing.
        // A request may have read the edit already.
        const mtime = statMtime(fileName);
        if (!this.hasSourceFile(fileName) || mtime === this.mtimes.get(fileName)) {
          continue;
        }
        const text = tryReadFile(fileName);
        if (text !== undefined) {
          this.checker.updateFile(fileName, text);
          this.mtimes.set(fileName, mtime);
        }
        continue;
      }

      if (this.getCommandLineFn) {
        this.pendingCreatedFiles.add(fileName);
      }
    }
  }

  getSourceFilePaths(): string[] {
    const program = this.checker.getProgram();
    if (!program) {
      return [];
    }
    return program
      .getSourceFiles()
      .map((sourceFile) => slash(sourceFile.fileName))
      .filter((fileName) => !fileName.includes('node_modules'));
  }

  dispose(): void {
    this.checker.clearCache();
    this.mtimes.clear();
    this.pendingCreatedFiles.clear();
  }
}

// What a project needs to build its checker, and to build a new one when the old one cannot forget.
export interface CheckerFactory {
  typescript: typeof ts;
  docgenTypeScript: DocgenTypeScript;
  createChecker: (commandLine: VueCommandLine) => ComponentMetaChecker;
}

function createVueProjectFactory(
  typescript: typeof ts
): ComponentMetaProjectFactory<VueComponentMetaProject, VueCommandLine> {
  const docgenTypeScript = createCompilerDocgenTypeScript(typescript);
  const factoryOf = (createChecker: CheckerFactory['createChecker']) => ({
    typescript,
    docgenTypeScript,
    createChecker,
  });
  const createInferredChecker = () =>
    createCheckerByJson(
      getProjectRoot(),
      { compilerOptions: INFERRED_COMPILER_OPTIONS, include: [] },
      CHECKER_OPTIONS
    );
  return {
    /**
     * Mirrors vue-component-meta's own config loading
     *
     * Matching the checker's recipe exactly means the manager matches files against the same set
     * the checker's program will contain — a plain TS parse would never list `.vue` files and every
     * SFC would fall through direct-include matching.
     *
     * @see https://github.com/vuejs/language-tools/blob/v3.3.2/packages/component-meta/index.ts —
     *   the two-step parse this reproduces.
     * @see https://github.com/vuejs/language-tools/blob/v3.3.8/packages/language-core/lib/compilerOptions.ts
     *   — `createParsedCommandLine` and its `readDirectory` stub.
     */
    parseCommandLine: (tsconfig) => {
      const commandLine = createParsedCommandLine(typescript, typescript.sys, tsconfig);
      const { fileNames } = typescript.parseJsonSourceFileConfigFileContent(
        typescript.readJsonConfigFile(tsconfig, typescript.sys.readFile),
        typescript.sys,
        dirname(tsconfig),
        {},
        tsconfig,
        undefined,
        getAllExtensions(commandLine.vueOptions).map((extension) => ({
          extension: extension.slice(1),
          isMixedContent: true,
          scriptKind: typescript.ScriptKind.Deferred,
        }))
      );
      return {
        ...commandLine,
        // Same workaround as React's `parseTsconfigCommandLine`: neutralize outDir, then normalize
        // separators for the manager's path comparisons.
        // fix https://github.com/johnsoncodehk/volar/issues/1786
        // https://github.com/microsoft/TypeScript/issues/30457
        options: { ...commandLine.options, outDir: undefined },
        fileNames: fileNames.map(slash),
      };
    },
    createConfiguredProject: (commandLine, tsconfig, getCommandLine) =>
      new VueComponentMetaProject(
        // The tsconfig's options, with only the files the program is built from.
        factoryOf(({ rootFileNames, projectReferences }) =>
          createCheckerByJson(
            dirname(tsconfig),
            {
              extends: tsconfig,
              files: rootFileNames,
              include: [],
              references: projectReferences?.map(({ path }) => ({ path })),
            },
            CHECKER_OPTIONS
          )
        ),
        commandLine,
        tsconfig,
        getCommandLine
      ),
    createInferredProject: () =>
      new VueComponentMetaProject(
        factoryOf(createInferredChecker),
        { options: {}, fileNames: [], errors: [] },
        undefined
      ),
  };
}

export class VueComponentMetaManager extends ComponentMetaManager<
  VueComponentMetaProject,
  VueCommandLine
> {
  constructor(
    public readonly typeScriptModule: typeof ts,
    options?: DocgenProgramOptions
  ) {
    super(typeScriptModule, createVueProjectFactory(typeScriptModule), options);
  }

  /**
   * Checker for the tsconfig project that covers `componentPath`, with that file guaranteed
   * present and fresh. Extraction only ever feeds the checker the component file — the story file
   * is parsed separately with babel. `storyPath` is the story that asks: the files it imports are
   * compared with the disk too, since they can declare types the component uses. `compared` is
   * what the call that asks compared already.
   */
  getCheckerForFile(
    componentPath: string,
    storyPath?: string,
    compared?: ComparedFiles
  ): ComponentMetaChecker {
    const project = this.getProjectForFile(componentPath);
    project.ensureFiles([componentPath]);
    project.ensureFresh(componentPath, this.requestFiles(storyPath), compared);
    return project.checker;
  }

  /**
   * Post-extraction heap check. Callers invoke it per payload, also in the middle of a list: a
   * large list would otherwise hold the types of all its components until its last one.
   */
  recycleIfHeapPressured(): void {
    this.recycleProjectsIfHeapPressured();
  }
}

function tryReadFile(fileName: string): string | undefined {
  try {
    return readFileSync(fileName, 'utf8');
  } catch {
    return undefined;
  }
}

// Resolves an import against the disk as it is now. TypeScript looks for `./Button.vue` as
// `./Button.d.vue.ts`, which the checker maps to the `.vue` file itself.
function resolveOnDisk(
  typescript: typeof ts,
  program: ts.Program,
  specifier: ts.StringLiteral,
  file: ts.SourceFile
): string | undefined {
  const sourceOf = (fileName: string) => fileName.replace(/\.d\.vue\.ts$/, '.vue');
  const host = {
    fileExists: (fileName: string) =>
      typescript.sys.fileExists(fileName) || typescript.sys.fileExists(sourceOf(fileName)),
    readFile: typescript.sys.readFile,
    // A linked workspace package resolves to its real path, outside `node_modules`.
    realpath: typescript.sys.realpath,
  };
  const resolved = typescript.resolveModuleName(
    specifier.text,
    file.fileName,
    program.getCompilerOptions(),
    host,
    undefined,
    undefined,
    program.getModeForUsageLocation(file, specifier)
  ).resolvedModule;
  return resolved && sourceOf(resolved.resolvedFileName);
}

function statMtime(fileName: string): number | undefined {
  try {
    return statSync(fileName).mtimeMs;
  } catch {
    return undefined;
  }
}
