import {
  NativeProject,
  importClosure,
  retryImportsOfCreatedFiles,
} from '@storybook/component-meta-typescript';

import type { StoryRef } from '../../getComponentImports.ts';
import type { ReactComponentMetaProject } from '../ComponentMetaProject.ts';
import { extractEntries } from '../extract-entries.ts';

export const WARMUP_DELAY_MS = 100;

export class NativeComponentMetaProject extends NativeProject implements ReactComponentMetaProject {
  private warmupTimer?: ReturnType<typeof setTimeout>;
  private entries: StoryRef[] = [];
  private readonly refusedImports = new Set<string>();

  private retryCreated(closure: string[]): boolean {
    return retryImportsOfCreatedFiles(
      this.typescript,
      this.getChecker(),
      closure.flatMap((fileName) => this.getSourceFile(fileName) ?? []),
      {
        resolve: (specifier, file) => this.resolveModuleOnDisk(specifier.text, file.fileName),
        inProgram: (fileName) => this.hasSourceFile(fileName),
        program: () => ({
          getSourceFile: (fileName) => this.getSourceFile(fileName),
          getTypeChecker: () => this.getChecker(),
        }),
        retry: (_, found) =>
          this.onFilesChanged(found.map((filePath) => ({ filePath, type: 'created' }))),
        refused: this.refusedImports,
      }
    );
  }

  extractPropsFromStories(entries: StoryRef[], previewFiles: string[] = []): void {
    if (this.disposed) {
      return;
    }
    this.entries = entries;
    const allFiles = entries.flatMap((entry) =>
      entry.component?.path ? [entry.storyPath, entry.component.path] : [entry.storyPath]
    );
    this.ensureFiles(allFiles);
    this.ensureFresh(allFiles);
    // Prop types can live in any file reachable through imports, not just the component file. The
    // preview's imports can declare them too.
    const entryFiles = [...allFiles, ...previewFiles].flatMap(
      (fileName) => this.getSourceFile(fileName) ?? []
    );
    let closure = importClosure(this.typescript, this.getChecker(), entryFiles);
    if (this.ensureFresh(closure)) {
      closure = importClosure(this.typescript, this.getChecker(), entryFiles);
    }
    // A file created for an import that failed can bring more files into reach, so look twice.
    for (let pass = 0; pass < 2 && this.retryCreated(closure); pass++) {
      closure = importClosure(this.typescript, this.getChecker(), entryFiles);
    }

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
