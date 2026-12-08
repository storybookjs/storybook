import { relative } from 'pathe';

import { normalizeStoryPath } from '../common/utils/paths.ts';
import { posix } from '../common/utils/posix.ts';
import { isInNodeModules, slash } from '../shared/utils/paths.ts';
import type { FileChange, ProgramRoots, ProjectFileSystem } from './types.ts';

export type FileSnapshotCache<Snapshot> = Map<string, [number | undefined, Snapshot | undefined]>;

/** Normalize program file paths and drop node_modules, for the manager's directory watching. */
export function filterSourceFilePaths(fileNames: readonly string[]): string[] {
  return fileNames.map(slash).filter((fileName) => !isInNodeModules(fileName));
}

/** The `stories` entries of the main config: their matchers' sources, relative to `workingDir`. */
export interface StoryFilePatterns {
  workingDir: string;
  patterns: string[];
}

/**
 * With `typescript.docgenTsconfig: 'auto'`, the default, a program is built from its tsconfig's story
 * files and its declaration files outside node_modules. Story files are what the `stories` entries
 * match; without entries, files named `*.stories.*` or `*.story.*`.
 */
export function createStoryRootFilter(storyFiles?: StoryFilePatterns) {
  const isStory = storyFiles?.patterns.length
    ? matchStories(storyFiles)
    : (fileName: string) => /[./](stories|story)\.([cm]?[jt]sx?|svelte)$/.test(fileName);
  return (fileName: string): boolean =>
    isStory(fileName) || (/\.d\.[cm]?ts$/.test(fileName) && !isInNodeModules(fileName));
}

// A file an import can resolve to: a module, a JSON file, a framework file or a folder. An editor's swap
// or temporary file is none of these, so it does not make every import resolve again.
function canSatisfyImport(fileName: string): boolean {
  const baseName = fileName.slice(fileName.lastIndexOf('/') + 1);
  return !baseName.includes('.') || /\.([cm]?[jt]sx?|json|vue|svelte)$/.test(baseName);
}

function matchStories({ workingDir, patterns }: StoryFilePatterns) {
  const matchers = patterns.map((pattern) => new RegExp(pattern));
  return (fileName: string) => {
    const importPath = posix(normalizeStoryPath(relative(workingDir, fileName)));
    return matchers.some((matcher) => matcher.test(importPath));
  };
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
    private readonly commandLine: { fileNames: string[] },
    private readonly snapshots: FileSnapshotCache<Snapshot>,
    private readonly createSnapshot: (text: string) => Snapshot,
    private readonly getCommandLineFn?: () => { fileNames: string[] },
    private readonly rootsOf: ProgramRoots = (fileNames) => [...fileNames]
  ) {}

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
    return [...new Set([...this.rootsOf(this.commandLine.fileNames), ...this.ensured])];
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
      if (!this.commandLine.fileNames.includes(fileName)) {
        this.commandLine.fileNames.push(fileName);
      }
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
        if (canSatisfyImport(fileName)) {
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
    const newFileNames = this.getCommandLineFn().fileNames.map(slash);
    if (!arrayItemsEqual(newFileNames, this.commandLine.fileNames)) {
      const current = new Set(newFileNames);
      [...this.ensured].filter((f) => !current.has(f)).forEach((f) => this.ensured.delete(f));
      this.commandLine.fileNames = newFileNames;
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
