import {
  type FileChange,
  filterSourceFilePaths,
  isDocgenRootFile,
} from 'storybook/internal/component-meta';
import { slash } from 'storybook/internal/common';

import { readFileSync } from 'node:fs';

import { NativeProject } from '@storybook/component-meta-typescript';

import type { StoryRef } from '../../getComponentImports.ts';
import type { ReactComponentMetaProject } from '../ComponentMetaProject.ts';
import { extractEntries } from '../extract-entries.ts';

export const WARMUP_DELAY_MS = 100;

export class NativeComponentMetaProject extends NativeProject implements ReactComponentMetaProject {
  private warmupTimer?: ReturnType<typeof setTimeout>;
  private entries: StoryRef[] = [];
  declare private rootFileCache?: Map<string, boolean>;

  protected override selectRootFiles(fileNames: string[]): string[] {
    const ownsFile = this.ownsFile;
    if (!ownsFile) {
      return fileNames;
    }
    // Set during the base constructor, before this class's fields exist.
    this.rootFileCache ??= new Map();
    const cache = this.rootFileCache;
    return fileNames.filter((fileName) => {
      let isRoot = cache.get(fileName);
      if (isRoot === undefined) {
        isRoot = isDocgenRootFile(fileName, readText, ownsFile);
        cache.set(fileName, isRoot);
      }
      return isRoot;
    });
  }

  override onFilesChanged(changes: FileChange[]): void {
    for (const { filePath } of changes) {
      this.rootFileCache?.delete(slash(filePath));
    }
    super.onFilesChanged(changes);
  }

  protected override ordersRootsLikeTsconfig(): boolean {
    return !!this.ownsFile;
  }

  override getSourceFilePaths(): string[] {
    const paths = super.getSourceFilePaths();
    return this.ownsFile
      ? [...new Set([...paths, ...filterSourceFilePaths(this.getCommandLine().fileNames)])]
      : paths;
  }

  extractPropsFromStories(entries: StoryRef[]): void {
    if (this.disposed) {
      return;
    }
    this.entries = entries;
    const allFiles = entries.flatMap((entry) =>
      entry.component?.path ? [entry.storyPath, entry.component.path] : [entry.storyPath]
    );
    this.ensureFiles(allFiles);
    this.ensureFresh(allFiles);

    try {
      extractEntries(
        {
          typescript: this.typescript,
          checker: this.getChecker(),
          program: { getSourceFile: (fileName) => this.getSourceFile(fileName) },
          resolveModule: (importId, fromFile) => this.resolveModule(importId, fromFile),
        },
        entries
      );
    } finally {
      this.typescript.releaseSourceFiles();
    }
  }

  protected override afterFilesChanged(): void {
    if (this.entries.length === 0) {
      return;
    }
    clearTimeout(this.warmupTimer);
    this.warmupTimer = setTimeout(() => {
      try {
        this.extractPropsFromStories(this.entries);
      } catch {
        // Warmup failure is non-fatal - extraction will still work on demand.
      }
    }, WARMUP_DELAY_MS);
    this.warmupTimer?.unref?.();
  }

  override dispose(): void {
    clearTimeout(this.warmupTimer);
    super.dispose();
  }
}

const readText = (fileName: string): string | undefined => {
  try {
    return readFileSync(fileName, 'utf8');
  } catch {
    return undefined;
  }
};
