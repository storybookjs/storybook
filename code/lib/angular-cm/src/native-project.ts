import { slash } from 'storybook/internal/common';

import {
  NativeProject,
  importClosure,
  retryImportsOfCreatedFiles,
} from '@storybook/component-meta-typescript';

import { type ComponentNames, debugExtraction, extractComponent } from './extract-component.ts';
import type { AngularComponentMetaResult } from './types.ts';

export class NativeAngularComponentMetaProject extends NativeProject {
  private readonly refusedImports = new Set<string>();

  /** The files `contextFiles` import are checked against the disk with the component's. */
  extract(
    componentPath: string,
    names: ComponentNames,
    contextFiles: string[] = []
  ): AngularComponentMetaResult | undefined {
    if (this.disposed) {
      return undefined;
    }
    const fileName = slash(componentPath);
    this.ensureFiles([fileName]);
    this.ensureFresh([fileName]);

    let sourceFile = this.getSourceFile(fileName);
    if (!sourceFile) {
      this.debug(`${fileName} is in no TypeScript program, so nothing was extracted from it`);
      return undefined;
    }
    // Sweeping every file the program has instead costs one stat per project file per component. The
    // story's and the preview's imports can declare types the component uses.
    const closureOf = () =>
      importClosure(
        this.typescript,
        this.getChecker(),
        [fileName, ...contextFiles].flatMap((name) => this.getSourceFile(slash(name)) ?? [])
      );
    let closure = closureOf();
    let changed = this.ensureFresh(closure);
    // After the edits, retry imports that failed but find a file now. A created file can bring more
    // files into reach, so look up to three times.
    for (let pass = 0; pass < 3 && (changed || this.retryCreated(closure)); pass++) {
      sourceFile = this.getSourceFile(fileName);
      if (!sourceFile) {
        this.debug(`${fileName} left the program while being refreshed`);
        return undefined;
      }
      closure = closureOf();
      changed = false;
    }
    return extractComponent(this.typescript, this.getChecker(), sourceFile, names, (message) =>
      this.debug(message)
    );
  }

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

  private debug(message: string): void {
    debugExtraction(this.configFileName, message);
  }
}
