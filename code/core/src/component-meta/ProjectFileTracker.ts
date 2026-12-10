import { isInNodeModules, slash } from '../shared/utils/paths.ts';
import type { FileChange, ProjectCommandLine, ProjectFileSystem } from './types.ts';

export type FileSnapshotCache<Snapshot> = Map<string, [number | undefined, Snapshot | undefined]>;

type RootedFiles = Pick<ProjectCommandLine, 'fileNames' | 'rootFileNames'>;

/** Normalize program file paths and drop node_modules, for the manager's directory watching. */
export function filterSourceFilePaths(fileNames: readonly string[]): string[] {
  return fileNames.map(slash).filter((fileName) => !isInNodeModules(fileName));
}

// A file an import can resolve to: a module, a JSON file, a framework file or a folder (a created folder
// with a dot in its name is asked of the file system). An editor's swap or temporary file is none of
// these, so it does not make every import resolve again.
function canSatisfyImport(fileName: string): boolean {
  const baseName = fileName.slice(fileName.lastIndexOf('/') + 1);
  return !baseName.includes('.') || /\.([cm]?[jt]sx?|json|vue|svelte)$/.test(baseName);
}

export class ProjectFileTracker<Snapshot> {
  private projectVersion = 0;
  private shouldCheckRootFiles = false;
  // A created file can satisfy an import that failed before; the next program re-resolves them all.
  private resolutionsStale = false;
  private resolutionsInvalidatedAt = -1;
  private readonly fileVersions = new Map<string, number>();

  constructor(
    private readonly fs: ProjectFileSystem,
    private readonly commandLine: RootedFiles,
    private readonly snapshots: FileSnapshotCache<Snapshot>,
    private readonly createSnapshot: (text: string) => Snapshot,
    private readonly getCommandLineFn?: () => RootedFiles
  ) {}

  // Files docgen asked for that the program did not hold. They stay roots, also when the tsconfig's
  // file list is read again.
  private readonly ensured = new Set<string>();

  getProjectVersion(): string {
    this.checkRootFilesUpdate();
    if (this.resolutionsStale) {
      this.resolutionsStale = false;
      this.resolutionsInvalidatedAt = this.projectVersion;
    }
    return this.projectVersion.toString();
  }

  // For the language service host: true while it builds the program of the version that follows a
  // created or deleted file.
  hasInvalidatedResolutions(): boolean {
    return this.projectVersion === this.resolutionsInvalidatedAt;
  }

  getScriptFileNames(): string[] {
    this.checkRootFilesUpdate();
    return this.roots();
  }

  private roots(): string[] {
    const { rootFileNames = this.commandLine.fileNames } = this.commandLine;
    return [...new Set([...rootFileNames, ...this.ensured])];
  }

  getScriptVersion(fileName: string): string {
    const normalized = slash(fileName);
    const edits = this.fileVersions.get(normalized) ?? 0;
    const cached = this.snapshots.get(normalized);
    if (cached) {
      // Mtime of the cached snapshot; deliberately no stat here. Freshness is driven by the watch
      // layer and ensureFresh deleting entries, keeping program syncs free of per-file fs churn.
      return `${edits}:${cached[0] ?? 0}`;
    }
    return `${edits}:${this.fs.sys.getModifiedTime?.(normalized)?.valueOf() ?? 0}`;
  }

  /** Mtime-checked read-through: re-reads the file only when its mtime moved or was evicted. */
  getSnapshot(fileName: string): Snapshot | undefined {
    const normalized = slash(fileName);
    const modifiedTime = this.fs.sys.getModifiedTime?.(normalized)?.valueOf();
    const cache = this.snapshots.get(normalized);
    if (!cache || cache[0] !== modifiedTime) {
      const text = this.fs.sys.fileExists(normalized)
        ? this.fs.sys.readFile(normalized)
        : undefined;
      this.snapshots.set(normalized, [
        modifiedTime,
        text !== undefined ? this.createSnapshot(text) : undefined,
      ]);
    }
    return this.snapshots.get(normalized)?.[1];
  }

  /**
   * Batch-add files to the project's root set (inferred projects and on-demand inclusion). Bumps
   * projectVersion once for the whole batch to avoid repeated program rebuilds.
   */
  ensureFiles(fileNames: string[]): void {
    const roots = new Set(this.roots());
    const missing = fileNames.map(slash).filter((fileName) => !roots.has(fileName));
    for (const fileName of missing) {
      this.ensured.add(fileName);
    }
    if (missing.length > 0) {
      this.projectVersion++;
    }
  }

  onFilesChanged(changes: FileChange[], isTracked: (fileName: string) => boolean): boolean {
    for (const { filePath } of changes) {
      const fileName = slash(filePath);
      this.snapshots.delete(fileName);
      this.bumpFileVersion(fileName);
    }

    const oldVersion = this.projectVersion;
    for (const { filePath, type } of changes) {
      const fileName = slash(filePath);
      if (type === 'changed') {
        if (isTracked(fileName)) {
          this.projectVersion++;
        }
      } else {
        this.projectVersion++;
        this.shouldCheckRootFiles = true;
        if (
          canSatisfyImport(fileName) ||
          (type === 'created' && this.fs.sys.directoryExists?.(fileName))
        ) {
          this.resolutionsStale = true;
        }
      }
    }
    return this.projectVersion !== oldVersion;
  }

  ensureFresh(fileNames: string[]): boolean {
    let stale = false;
    for (const fileName of fileNames) {
      const normalized = slash(fileName);
      const cache = this.snapshots.get(normalized);
      if (!cache) {
        continue;
      }
      const currentMtime = this.fs.sys.getModifiedTime?.(normalized)?.valueOf();
      if (cache[0] !== currentMtime) {
        this.snapshots.delete(normalized);
        this.bumpFileVersion(normalized);
        stale = true;
      }
    }
    if (stale) {
      this.projectVersion++;
    }
    return stale;
  }

  private bumpFileVersion(fileName: string): void {
    this.fileVersions.set(fileName, (this.fileVersions.get(fileName) ?? 0) + 1);
  }

  private checkRootFilesUpdate(): void {
    if (!this.shouldCheckRootFiles) {
      return;
    }
    this.shouldCheckRootFiles = false;

    if (!this.getCommandLineFn) {
      return;
    }
    const { fileNames, rootFileNames } = this.getCommandLineFn();
    const newFileNames = fileNames.map(slash);
    if (!arrayItemsEqual(newFileNames, this.commandLine.fileNames)) {
      this.commandLine.fileNames = newFileNames;
      this.commandLine.rootFileNames = rootFileNames?.map(slash);
      this.projectVersion++;
    }
  }
}

// Adapted from the root-file-set comparison in @volar/kit's createChecker.
function arrayItemsEqual(a: string[], b: string[]) {
  if (a.length !== b.length) {
    return false;
  }
  const set = new Set(a);
  for (const file of b) {
    if (!set.has(file)) {
      return false;
    }
  }
  return true;
}
