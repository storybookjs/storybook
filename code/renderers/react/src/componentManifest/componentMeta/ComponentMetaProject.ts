/**
 * One TypeScript LanguageService per tsconfig, built on the checker and project-host patterns from
 * `@volar/typescript`. Freshness is not decided here: the snapshot cache, projectVersion gate and
 * root-set re-checks all live in core's `ProjectFileTracker`, which the Angular analyzer shares.
 */
import {
  type FileChange,
  type FileSnapshotCache,
  ProgramBackedProject,
  ProjectFileTracker,
} from 'storybook/internal/component-meta';

import { FileMap, createLanguage } from '@volar/language-core';
import {
  type TypeScriptProjectHost,
  createLanguageServiceHost,
  resolveFileLanguageId,
} from '@volar/typescript';
import * as path from 'path';
import type ts from 'typescript';

import type { StoryRef } from '../getComponentImports.ts';
import {
  type DocgenTypeScript,
  createCompilerDocgenTypeScript,
  importClosure,
  retryImportsOfCreatedFiles,
} from '@storybook/component-meta-typescript';
import { extractEntries } from './extract-entries.ts';

export interface ReactComponentMetaProject {
  /** `previewFiles` are checked against the disk with the entries' imports. */
  extractPropsFromStories(entries: StoryRef[], previewFiles?: string[]): void;
}

export class ComponentMetaProject
  extends ProgramBackedProject<ts.IScriptSnapshot, ts.SourceFile | undefined>
  implements ReactComponentMetaProject
{
  protected readonly service: ts.LanguageService;
  /** Invalidation state machine shared with the Angular component-meta project. */
  protected readonly files: ProjectFileTracker<ts.IScriptSnapshot>;
  private readonly docgenTypeScript: DocgenTypeScript;
  private warmupTimer?: ReturnType<typeof setTimeout>;
  /** Entries to extract - set by the generator, replayed during warmup for targeted type resolution. */
  private entries: StoryRef[] = [];
  private readonly refusedImports = new Set<string>();

  constructor(
    private typescript: typeof ts,
    private commandLine: ts.ParsedCommandLine,
    public readonly configFileName: string | undefined,
    /** Shared snapshot cache owned by ComponentMetaManager. */
    fsFileSnapshots: FileSnapshotCache<ts.IScriptSnapshot> = new Map(),
    getCommandLineFn?: () => ts.ParsedCommandLine,
    /**
     * Shared by ComponentMetaManager so projects with matching compiler options reuse parsed+bound
     * SourceFiles. The snapshot cache above dedupes the file *reads*, not the ASTs: without a shared
     * registry each LanguageService re-parses lib.d.ts, React's types and node_modules from scratch.
     */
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

    // Adapted from the language construction in @volar/kit's createChecker.
    const language = createLanguage<string>(
      [{ getLanguageId: (fileName: string) => resolveFileLanguageId(fileName) }],
      new FileMap(typescript.sys.useCaseSensitiveFileNames),
      (fileName, includeFsFiles) => {
        if (!includeFsFiles) {
          return;
        }
        const snapshot = this.files.getSnapshot(fileName);
        if (snapshot) {
          language.scripts.set(fileName, snapshot);
        } else {
          language.scripts.delete(fileName);
        }
      }
    );

    // Adapted from the project host in @volar/kit's createChecker.
    const projectHost: TypeScriptProjectHost = {
      getCurrentDirectory: () =>
        configFileName
          ? path.dirname(configFileName)
          : (commandLine.options.rootDir ?? process.cwd()),
      getCompilationSettings: () => {
        return this.commandLine.options;
      },
      getProjectReferences: () => {
        return this.commandLine.projectReferences;
      },
      // getProjectVersion gates the language service's host re-sync; the tracker funnels every
      // invalidation into it.
      getProjectVersion: () => this.files.getProjectVersion(),
      getScriptFileNames: () => this.files.getScriptFileNames(),
    };

    // Adapted from @volar/typescript's createProject.
    const { languageServiceHost } = createLanguageServiceHost(
      typescript,
      typescript.sys,
      language,
      (s) => s, // asScriptId - identity for React (no URI mapping needed)
      projectHost
    );
    const getHostScriptVersion = languageServiceHost.getScriptVersion;
    this.service = typescript.createLanguageService(
      Object.assign(languageServiceHost, {
        // Like tsserver, read a referenced project's sources instead of its .d.ts output, so its
        // components stay in the program. The flag is internal on LanguageServiceHost's typings.
        useSourceOfProjectReferenceRedirect: () => true,
        // The registry hands a file parsed by one project to another project that asks for the same
        // version. The host counts versions from 0 for each project, so the mtime tells them apart.
        getScriptVersion: (fileName: string) => {
          const hostVersion = getHostScriptVersion(fileName);
          return `${hostVersion}:${this.files.getScriptVersion(fileName)}`;
        },
        hasInvalidatedResolutions: (fileName: string) =>
          this.files.hasInvalidatedResolutions(fileName),
      }),
      this.documentRegistry
    );
  }

  getCommandLine(): ts.ParsedCommandLine {
    return this.commandLine;
  }

  // ---------------------------------------------------------------------------
  // Project management
  // ---------------------------------------------------------------------------

  /** Cancels the warmup the base does not know about. */
  override dispose(): void {
    clearTimeout(this.warmupTimer);
    super.dispose();
  }

  getSourceFile(fileName: string): ts.SourceFile | undefined {
    return this.service.getProgram()?.getSourceFile(fileName);
  }

  override onFilesChanged(changes: FileChange[]): void {
    // Membership probe against the pre-event program; captured once so the batch cannot rebuild
    // the program mid-loop.
    const program = this.service.getProgram();
    const versionMoved = this.files.onFilesChanged(
      changes,
      (fileName) => !!program?.getSourceFile(fileName)
    );

    // Targeted warmup: re-extract in the background so the next request is instant. Only the types
    // the stories actually need get resolved, and the type checker caches those, so the
    // real extraction that follows hits cached results.
    if (versionMoved && this.entries.length > 0) {
      clearTimeout(this.warmupTimer);
      this.warmupTimer = setTimeout(() => {
        try {
          this.extractPropsFromStories(this.entries);
        } catch {
          // Warmup failure is non-fatal - extraction will still work on demand.
        }
      }, 100);
      this.warmupTimer?.unref?.();
    }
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

  extractPropsFromStories(entries: StoryRef[], previewFiles: string[] = []): void {
    this.entries = entries;

    const allFiles = entries.flatMap((entry) =>
      entry.component?.path ? [entry.storyPath, entry.component.path] : [entry.storyPath]
    );
    this.ensureFiles(allFiles);
    this.files.ensureFresh(allFiles);

    let program = this.service.getProgram();
    if (!program) {
      return;
    }
    // Prop types can live in any file reachable through imports, not just the component file. The
    // preview's imports can declare them too.
    const entryFiles = [...allFiles, ...previewFiles].flatMap(
      (fileName) => this.getSourceFile(fileName) ?? []
    );
    let closure = importClosure(this.docgenTypeScript, program.getTypeChecker(), entryFiles);
    if (this.files.ensureFresh(closure)) {
      program = this.service.getProgram();
      if (!program) {
        return;
      }
      closure = importClosure(this.docgenTypeScript, program.getTypeChecker(), entryFiles);
    }
    // A file created for an import that failed can bring more files into reach, so look twice.
    for (let pass = 0; pass < 2 && this.retryCreated(program, closure); pass++) {
      program = this.service.getProgram();
      if (!program) {
        return;
      }
      closure = importClosure(this.docgenTypeScript, program.getTypeChecker(), entryFiles);
    }
    extractEntries(
      {
        typescript: this.docgenTypeScript,
        checker: program.getTypeChecker(),
        program,
        resolveModule: (importId, fromFile) =>
          this.typescript.resolveModuleName(
            importId,
            fromFile,
            this.commandLine.options,
            this.typescript.sys
          ).resolvedModule?.resolvedFileName,
      },
      entries
    );
  }
}
