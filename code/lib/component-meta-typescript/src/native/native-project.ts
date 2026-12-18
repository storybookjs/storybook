import {
  type ComponentMetaProjectBase,
  type FileChange,
  type ProjectCommandLine,
  filterSourceFilePaths,
} from 'storybook/internal/component-meta';

import { statSync } from 'node:fs';

import { slash } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { dirname } from 'pathe';
import type ts from 'typescript';
import type {
  API,
  CreateSnapshotParams,
  ModuleResolver,
  Project,
  RawCompilerOptions,
  Snapshot,
} from 'typescript-native/sync';

import type { DocgenTypeChecker } from '../docgen-typescript.ts';
import {
  type ComparedFiles,
  isLocalAmbientDeclaration,
  refreshImports,
} from '../import-closure.ts';
import { NativeFacades } from './native-facades.ts';
import type { NativeDocgenTypeScript } from './native-typescript.ts';
import { type ProgramSource, SyntheticProgramSource } from './program-source.ts';

export interface NativeCommandLine extends ProjectCommandLine {
  options: RawCompilerOptions;
}

export abstract class NativeProject implements ComponentMetaProjectBase {
  private snapshot: Snapshot;
  private project: Project;
  private rootFiles: Set<string>;
  private moduleResolver?: ModuleResolver;
  private facades?: NativeFacades;
  private fileMtimes = new Map<string, number | undefined>();
  private readonly refusedImports = new Set<string>();
  private readonly createdAt = Date.now();
  private commandLineStale = false;
  private readonly deletedRoots = new Set<string>();
  protected disposed = false;

  constructor(
    private readonly api: API,
    protected readonly typescript: NativeDocgenTypeScript,
    private commandLine: NativeCommandLine,
    readonly configFileName: string | undefined,
    private readonly getCommandLineFn?: () => NativeCommandLine,
    private readonly programSource: ProgramSource = new SyntheticProgramSource()
  ) {
    this.rootFiles = new Set(commandLine.rootFileNames ?? commandLine.fileNames);
    this.trackAmbientMtimes(this.rootFiles);
    this.snapshot = programSource.open(api, this.rootFiles, commandLine);
    const project = programSource.find(this.snapshot);
    if (!project) {
      this.snapshot.dispose();
      throw new Error(`TypeScript created no program for ${configFileName ?? 'inferred files'}`);
    }
    this.project = project;
  }

  getCommandLine(): NativeCommandLine {
    this.syncCommandLine();
    return this.commandLine;
  }

  hasSourceFile(fileName: string): boolean {
    return this.project.program.getSourceFile(fileName) !== undefined;
  }

  getSourceFilePaths(): string[] {
    this.syncCommandLine();
    return filterSourceFilePaths(this.project.program.getSourceFileNames());
  }

  getSourceFile(fileName: string): ts.SourceFile | undefined {
    return this.project.program.getSourceFile(fileName) as ts.SourceFile | undefined;
  }

  /** The content mapper that turned `fileName` into TypeScript, if one did. */
  getContentMapper(fileName: string): string | undefined {
    return this.project.program.getSourceFile(fileName)?.contentMapper;
  }

  getSyntacticDiagnostics(fileName: string): string[] {
    return this.project.program.getSyntacticDiagnostics(fileName).map(({ text }) => text);
  }

  ensureFiles(fileNames: string[]): void {
    this.syncCommandLine();
    const missing = fileNames.filter(
      (fileName) => !this.rootFiles.has(fileName) && !this.hasSourceFile(fileName)
    );
    if (missing.length === 0) {
      return;
    }
    const rootFiles = new Set([...this.rootFiles, ...missing]);
    this.trackAmbientMtimes(missing);
    this.replaceSnapshot(
      this.snapshot.update(
        this.programSource.retarget(rootFiles, this.commandLine, { ensurePrograms: true })
      )
    );
    this.rootFiles = rootFiles;
  }

  onFilesChanged(changes: FileChange[]): void {
    if (this.disposed) {
      return;
    }
    try {
      if (this.applyFileChanges(changes)) {
        this.afterFilesChanged();
      }
    } catch (error) {
      logger.debug(`[component-meta] Ignoring file changes for ${this.configFileName}: ${error}`);
    }
  }

  protected afterFilesChanged(): void {}

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.moduleResolver?.dispose();
    this.snapshot.dispose();
  }

  protected ensureFresh(fileNames: string[]): boolean {
    const changed: string[] = [];
    const mtimes = new Map<string, number | undefined>();
    for (const fileName of new Set(fileNames)) {
      const key = slash(fileName);
      const mtime = modifiedTime(fileName);
      const stale = this.fileMtimes.has(key)
        ? this.fileMtimes.get(key) !== mtime
        : mtime !== undefined && mtime > this.createdAt;
      if (stale) {
        changed.push(fileName);
      }
      mtimes.set(key, mtime);
    }
    if (changed.length > 0) {
      this.replaceSnapshot(
        this.snapshot.update({ fileNotifications: { changed }, ensurePrograms: true })
      );
    }
    for (const [key, mtime] of mtimes) {
      this.fileMtimes.set(key, mtime);
    }
    return changed.length > 0;
  }

  /**
   * Makes the program current for a docs request that reads `entryFileNames`. `compared` is what
   * the call of the request compared already.
   */
  protected refreshImports(entryFileNames: readonly string[], compared?: ComparedFiles): void {
    refreshImports(
      this.typescript,
      {
        getProgram: () => ({
          getSourceFile: (fileName) => this.getSourceFile(fileName),
          getTypeChecker: () => this.getChecker(),
        }),
        ensureFresh: (fileNames) => this.ensureFresh(fileNames),
        // Without a snapshot, the resolver reads the disk as it is now, including files created
        // since; a content mapper's extensions exist only on a snapshot of its configured project.
        resolve: (specifier, file) =>
          this.getModuleResolver().resolveModuleName(specifier.text, dirname(file.fileName))
            .resolvedModule?.resolvedFileName ??
          this.resolveWithFreshSnapshot(specifier.text, dirname(file.fileName)),
        retry: (_, found) =>
          this.onFilesChanged(found.map((filePath) => ({ filePath, type: 'created' }))),
        refused: this.refusedImports,
        getTrackedMtime: (trackedFile) => this.fileMtimes.get(slash(trackedFile)),
        projectInfo: {
          configFileName: this.configFileName,
          getFileNames: () => this.commandLine.fileNames,
          getOwnedFileNames: () =>
            this.commandLine.getOwnedFileNames?.() ?? this.commandLine.fileNames,
        },
      },
      entryFileNames,
      compared,
      this
    );
  }

  protected getChecker(): DocgenTypeChecker {
    this.facades ??= new NativeFacades(this.project, this.typescript);
    return this.facades.createChecker();
  }

  protected resolveModule(importId: string, fromFile: string): string | undefined {
    return this.getModuleResolver().resolveModuleName(importId, dirname(fromFile), undefined, {
      snapshot: this.snapshot,
    }).resolvedModule?.resolvedFileName;
  }

  private resolveWithFreshSnapshot(importId: string, containingDir: string): string | undefined {
    const fresh = this.snapshot.update({ fileNotifications: {} });
    try {
      return this.getModuleResolver().resolveModuleName(importId, containingDir, undefined, {
        snapshot: fresh,
      }).resolvedModule?.resolvedFileName;
    } finally {
      fresh.dispose();
    }
  }

  private applyFileChanges(changes: FileChange[]): boolean {
    const byType = (type: FileChange['type']) =>
      changes.filter((change) => change.type === type).map((change) => change.filePath);
    const created = byType('created');
    const deleted = byType('deleted');
    const changed = byType('changed');
    const known = changes.some((change) => this.hasSourceFile(change.filePath));

    const rootFiles = new Set(this.rootFiles);
    let rootsChanged = false;
    for (const fileName of deleted) {
      this.deletedRoots.add(fileName);
      if (rootFiles.delete(fileName)) {
        rootsChanged = true;
      }
    }
    for (const fileName of created) {
      this.deletedRoots.delete(fileName);
    }
    if ((created.length > 0 || deleted.length > 0) && this.getCommandLineFn) {
      this.commandLineStale = true;
    }

    const reachesProgram = known || rootsChanged || created.length > 0;
    if (reachesProgram) {
      const snapshotChanges: CreateSnapshotParams = {
        fileNotifications: { changed, created, deleted },
        ensurePrograms: true,
      };
      this.replaceSnapshot(
        this.snapshot.update(
          rootsChanged
            ? this.programSource.retarget(rootFiles, this.commandLine, snapshotChanges)
            : snapshotChanges
        )
      );
      if (rootsChanged) {
        this.rootFiles = rootFiles;
      }
      for (const fileName of [...changed, ...created]) {
        this.fileMtimes.set(slash(fileName), modifiedTime(fileName));
      }
      for (const fileName of deleted) {
        this.fileMtimes.delete(slash(fileName));
      }
    }
    return reachesProgram;
  }

  private trackAmbientMtimes(fileNames: Iterable<string>): void {
    for (const fileName of fileNames) {
      const key = slash(fileName);
      if (isLocalAmbientDeclaration(key) && !this.fileMtimes.has(key)) {
        this.fileMtimes.set(key, modifiedTime(fileName));
      }
    }
  }

  // Re-read on demand so a burst of file events does not spawn `tsc --showConfig` per file.
  private syncCommandLine(): void {
    if (!this.commandLineStale || !this.getCommandLineFn) {
      return;
    }
    const commandLine = this.getCommandLineFn();
    this.commandLineStale = false;
    const rootFiles = new Set([
      ...this.rootFiles,
      ...(commandLine.rootFileNames ?? commandLine.fileNames),
    ]);
    for (const fileName of this.deletedRoots) {
      rootFiles.delete(fileName);
    }
    this.deletedRoots.clear();
    const rootsChanged =
      rootFiles.size !== this.rootFiles.size ||
      [...rootFiles].some((fileName) => !this.rootFiles.has(fileName));

    if (rootsChanged) {
      this.trackAmbientMtimes(rootFiles);
      this.replaceSnapshot(
        this.snapshot.update(
          this.programSource.retarget(rootFiles, commandLine, { ensurePrograms: true })
        )
      );
    }
    this.commandLine = commandLine;
    this.rootFiles = rootFiles;
    this.moduleResolver?.dispose();
    this.moduleResolver = undefined;
  }

  private getModuleResolver(): ModuleResolver {
    this.moduleResolver ??= this.api.createModuleResolver(this.commandLine.options);
    return this.moduleResolver;
  }

  private replaceSnapshot(next: Snapshot): void {
    const project = this.programSource.find(next);
    if (!project) {
      next.dispose();
      throw new Error(
        `TypeScript dropped the program of ${this.configFileName ?? 'inferred files'}`
      );
    }
    const previous = this.snapshot;
    this.snapshot = next;
    this.project = project;
    this.facades = undefined;
    previous.dispose();
  }
}

const modifiedTime = (fileName: string): number | undefined => {
  try {
    return statSync(fileName).mtimeMs;
  } catch {
    return undefined;
  }
};
