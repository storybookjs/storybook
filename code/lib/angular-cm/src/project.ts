import { slash } from 'storybook/internal/common';
import {
  type FileSnapshotCache,
  type ProjectCommandLine,
  ProgramBackedProject,
  ProjectFileTracker,
} from 'storybook/internal/component-meta';

import * as path from 'node:path';

import type * as ts from 'typescript';
import {
  type ComparedFiles,
  type DocgenTypeScript,
  createCompilerDocgenTypeScript,
  type RefreshHost,
  createLanguageServiceRefreshHost,
  refreshImports,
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
  private readonly refreshHost: RefreshHost;

  constructor(
    private typescript: typeof ts,
    private commandLine: ts.ParsedCommandLine & Pick<ProjectCommandLine, 'getOwnedFileNames'>,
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
    this.refreshHost = createLanguageServiceRefreshHost(
      typescript,
      this.service,
      this.files,
      () => this.commandLine.options,
      {
        configFileName: this.configFileName,
        getFileNames: () => this.commandLine.fileNames,
        getOwnedFileNames: () =>
          this.commandLine.getOwnedFileNames?.() ?? this.commandLine.fileNames,
      }
    );
  }

  getCommandLine(): ts.ParsedCommandLine {
    return this.commandLine;
  }

  /**
   * `requestFiles` are the other files the request reads: the story that asks and the preview.
   * `compared` is what the call that asks compared with the disk already.
   */
  extract(
    componentPath: string,
    names: ComponentNames,
    requestFiles: string[] = [],
    compared?: ComparedFiles
  ): AngularComponentMetaResult | undefined {
    const fileName = slash(componentPath);

    // Extractions can land inside the watcher's debounce window, or with no watcher at all.
    this.files.ensureFresh([fileName]);
    if (!this.service.getProgram()?.getSourceFile(fileName)) {
      // Not in the root set: an inferred project, or a component outside the tsconfig's include.
      this.ensureFiles([fileName]);
    }
    refreshImports(
      this.docgenTypeScript,
      this.refreshHost,
      [fileName, ...requestFiles],
      compared,
      this
    );

    const program = this.service.getProgram();
    const sourceFile = program?.getSourceFile(fileName);
    if (!program || !sourceFile) {
      this.debug(`${fileName} is in no TypeScript program, so nothing was extracted from it`);
      return undefined;
    }
    return extractComponent(
      this.docgenTypeScript,
      program.getTypeChecker(),
      sourceFile,
      names,
      (message) => this.debug(message)
    );
  }

  private debug(message: string): void {
    debugExtraction(this.configFileName, message);
  }
}
