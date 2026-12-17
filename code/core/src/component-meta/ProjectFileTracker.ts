import { isInNodeModules, slash } from '../shared/utils/paths.ts';
import type { FileChange, ProjectCommandLine, ProjectFileSystem } from './types.ts';

export type FileSnapshotCache<Snapshot> = Map<string, [number | undefined, Snapshot | undefined]>;

type RootedFiles = Pick<ProjectCommandLine, 'fileNames' | 'rootFileNames' | 'getOwnedFileNames'>;

/** Normalize program file paths and drop node_modules, for the manager's directory watching. */
export function filterSourceFilePaths(fileNames: readonly string[]): string[] {
  return fileNames.map(slash).filter((fileName) => !isInNodeModules(fileName));
}

export class ProjectFileTracker<Snapshot> {
  private projectVersion = 0;
  private shouldCheckRootFiles = false;
  private readonly fileVersions = new Map<string, number>();
  // TypeScript lowercases the paths it asks about on a case-insensitive file system.
  private reresolve = { version: -1, fileNames: new Set<string>() };
  // Mtime of the text this project's program got, per file. The snapshots are shared with other
  // projects, so a snapshot that matches the disk may be newer than what this program holds.
  private readonly servedMtimes = new Map<string, number | undefined>();

  constructor(
    private readonly fs: ProjectFileSystem,
    private readonly commandLine: RootedFiles,
    private readonly snapshots: FileSnapshotCache<Snapshot>,
    private readonly createSnapshot: (text: string) => Snapshot,
    private readonly getCommandLineFn?: () => RootedFiles
  ) {}

  getProjectVersion(): string {
    this.checkRootFilesUpdate();
    return this.projectVersion.toString();
  }

  getScriptFileNames(): string[] {
    this.checkRootFilesUpdate();
    return this.roots();
  }

  private roots(): string[] {
    return this.commandLine.rootFileNames ?? this.commandLine.fileNames;
  }

  getScriptVersion(fileName: string): string {
    const normalized = slash(fileName);
    const edits = this.fileVersions.get(normalized) ?? 0;
    const cached = this.snapshots.get(normalized);
    // The cached snapshot's mtime, deliberately without a stat. Freshness is driven by the watch
    // layer and ensureFresh, keeping program syncs free of per-file fs churn.
    const mtime = cached ? cached[0] : this.fs.sys.getModifiedTime?.(normalized)?.valueOf();
    this.servedMtimes.set(normalized, mtime);
    return `${edits}:${mtime ?? 0}`;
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
   * projectVersion once for the whole batch to avoid repeated program rebuilds. A changed file list
   * of the tsconfig replaces the roots; the next docs request adds its files again.
   */
  ensureFiles(fileNames: string[]): void {
    const roots = this.roots();
    const missing = fileNames.map(slash).filter((fileName) => !roots.includes(fileName));
    if (missing.length > 0) {
      roots.push(...missing);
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
      }
    }
    return this.projectVersion !== oldVersion;
  }

  ensureFresh(fileNames: string[]): boolean {
    let stale = false;
    for (const fileName of fileNames) {
      const normalized = slash(fileName);
      const cache = this.snapshots.get(normalized);
      if (!cache && !this.servedMtimes.has(normalized)) {
        continue;
      }
      const currentMtime = this.fs.sys.getModifiedTime?.(normalized)?.valueOf();
      if (cache && cache[0] !== currentMtime) {
        this.snapshots.delete(normalized);
        this.bumpFileVersion(normalized);
        stale = true;
      } else if (
        this.servedMtimes.has(normalized) &&
        this.servedMtimes.get(normalized) !== currentMtime
      ) {
        // Another project read the edit first.
        stale = true;
      }
    }
    if (stale) {
      this.projectVersion++;
    }
    return stale;
  }

  /** Returns the mtime recorded when this project's program read `fileName`, if known. */
  getTrackedMtime(fileName: string): number | undefined {
    const normalized = slash(fileName);
    return this.servedMtimes.get(normalized) ?? this.snapshots.get(normalized)?.[0];
  }

  /** Makes the next program resolve the imports of these files again. */
  invalidateResolutions(fileNames: string[]): void {
    const lowerCased = fileNames.map((fileName) => slash(fileName).toLowerCase());
    this.reresolve = { version: ++this.projectVersion, fileNames: new Set(lowerCased) };
  }

  hasInvalidatedResolutions(fileName: string): boolean {
    return (
      this.reresolve.version === this.projectVersion &&
      this.reresolve.fileNames.has(slash(fileName).toLowerCase())
    );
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
    const { fileNames, rootFileNames, getOwnedFileNames } = this.getCommandLineFn();
    const newFileNames = fileNames.map(slash);
    if (!arrayItemsEqual(newFileNames, this.commandLine.fileNames)) {
      this.commandLine.fileNames = newFileNames;
      this.commandLine.rootFileNames = rootFileNames?.map(slash);
      this.commandLine.getOwnedFileNames = getOwnedFileNames;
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
