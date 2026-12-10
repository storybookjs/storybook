import { slash } from 'storybook/internal/common';
import {
  type FileSnapshotCache,
  ProgramBackedProject,
  ProjectFileTracker,
} from 'storybook/internal/component-meta';

import * as path from 'node:path';

import type * as ts from 'typescript';
import {
  type DocgenTypeScript,
  createCompilerDocgenTypeScript,
  importClosure,
  retryImportsOfCreatedFiles,
} from '@storybook/component-meta-typescript';

import { type ComponentNames, debugExtraction, extractComponent } from './extract-component.ts';
import type { AngularComponentMetaResult } from './types.ts';

export type FsFileSnapshots = FileSnapshotCache<ts.IScriptSnapshot>;

// TypeScript reads `hasInvalidatedResolutions` from the host, but its public type leaves it out.
type LanguageServiceHost = ts.LanguageServiceHost & {
  hasInvalidatedResolutions(fileName: string): boolean;
};

// The host is hand-written instead of Volar's because Angular components are plain TS files,
// needing no language plugins or script-id mapping.
export class AngularComponentMetaProject extends ProgramBackedProject<
  ts.IScriptSnapshot,
  ts.SourceFile | undefined
> {
  protected readonly service: ts.LanguageService;
  protected readonly files: ProjectFileTracker<ts.IScriptSnapshot>;
  private readonly docgenTypeScript: DocgenTypeScript;
  private readonly refusedImports = new Set<string>();

  constructor(
    private typescript: typeof ts,
    private commandLine: ts.ParsedCommandLine,
    public readonly configFileName: string | undefined,
    fsFileSnapshots: FsFileSnapshots = new Map(),
    getCommandLineFn?: () => ts.ParsedCommandLine,
    private documentRegistry?: ts.DocumentRegistry
  ) {
    super();
    this.docgenTypeScript = createCompilerDocgenTypeScript(typescript);
    this.files = new ProjectFileTracker(
      typescript,
      commandLine,
      fsFileSnapshots,
      (text) => typescript.ScriptSnapshot.fromString(text),
      getCommandLineFn
    );
    const { sys } = typescript;
    // No `getProjectReferences`: honoring it drops a referenced project's files from this program.
    const host: LanguageServiceHost = {
      getCompilationSettings: () => this.commandLine.options,
      // TS only re-reads script names, versions and snapshots when this string moves.
      getProjectVersion: () => this.files.getProjectVersion(),
      getScriptFileNames: () => this.files.getScriptFileNames(),
      getScriptVersion: (fileName) => this.files.getScriptVersion(fileName),
      getScriptSnapshot: (fileName) => this.files.getSnapshot(fileName),
      getCurrentDirectory: () =>
        configFileName
          ? path.dirname(configFileName)
          : (this.commandLine.options.rootDir ?? process.cwd()),
      getDefaultLibFileName: (options) => typescript.getDefaultLibFilePath(options),
      useCaseSensitiveFileNames: () => sys.useCaseSensitiveFileNames,
      fileExists: (fileName) => sys.fileExists(fileName),
      readFile: (fileName, encoding) => sys.readFile(fileName, encoding),
      // Without realpath TS cannot dedupe symlinked packages, splitting type identities.
      realpath: sys.realpath?.bind(sys),
      directoryExists: (directoryName) => sys.directoryExists(directoryName),
      getDirectories: (directoryName) => sys.getDirectories(directoryName),
      readDirectory: (dirName, extensions, exclude, include, depth) =>
        sys.readDirectory(dirName, extensions, exclude, include, depth),
      hasInvalidatedResolutions: (fileName) => this.files.hasInvalidatedResolutions(fileName),
    };
    this.service = typescript.createLanguageService(host, this.documentRegistry);
  }

  getCommandLine(): ts.ParsedCommandLine {
    return this.commandLine;
  }

  /** The files `contextFiles` import are checked against the disk with the component's. */
  extract(
    componentPath: string,
    names: ComponentNames,
    contextFiles: string[] = []
  ): AngularComponentMetaResult | undefined {
    const fileName = slash(componentPath);

    // Extractions can land inside the watcher's debounce window, or with no watcher at all.
    this.files.ensureFresh([fileName]);

    let program = this.service.getProgram();
    let sourceFile = program?.getSourceFile(fileName);
    if (!sourceFile) {
      // Not in the root set: an inferred project, or a component outside the tsconfig's include.
      this.ensureFiles([fileName]);
      program = this.service.getProgram();
      sourceFile = program?.getSourceFile(fileName);
    }
    if (!program || !sourceFile) {
      this.debug(`${fileName} is in no TypeScript program, so nothing was extracted from it`);
      return undefined;
    }

    // Sweeping every cached snapshot instead costs one stat per project file per component. The
    // story's and the preview's imports can declare types the component uses.
    const closureOf = (current: ts.Program) =>
      importClosure(
        this.docgenTypeScript,
        current.getTypeChecker(),
        [fileName, ...contextFiles].flatMap((name) => current.getSourceFile(slash(name)) ?? [])
      );
    let closure = closureOf(program);
    let changed = this.files.ensureFresh(closure);
    // After the edits, retry imports that failed but find a file now. A created file can bring more
    // files into reach, so look up to three times.
    for (let pass = 0; pass < 3 && (changed || this.retryCreated(program, closure)); pass++) {
      program = this.service.getProgram();
      sourceFile = program?.getSourceFile(fileName);
      if (!program || !sourceFile) {
        this.debug(`${fileName} left the program while being refreshed`);
        return undefined;
      }
      closure = closureOf(program);
      changed = false;
    }

    return extractComponent(
      this.docgenTypeScript,
      program.getTypeChecker(),
      sourceFile,
      names,
      (message) => this.debug(message)
    );
  }

  private retryCreated(program: ts.Program, closure: string[]): boolean {
    return retryImportsOfCreatedFiles(
      this.docgenTypeScript,
      program.getTypeChecker(),
      closure.flatMap((fileName) => program.getSourceFile(fileName) ?? []),
      {
        resolve: (specifier, file) =>
          this.typescript.resolveModuleName(
            specifier.text,
            file.fileName,
            this.commandLine.options,
            this.typescript.sys,
            undefined,
            undefined,
            program.getModeForUsageLocation(file, specifier)
          ).resolvedModule?.resolvedFileName,
        inProgram: (fileName) => !!this.service.getProgram()?.getSourceFile(fileName),
        program: () => this.service.getProgram(),
        retry: (importers) => this.files.invalidateResolutions(importers),
        refused: this.refusedImports,
      }
    );
  }

  private debug(message: string): void {
    debugExtraction(this.configFileName, message);
  }
}
