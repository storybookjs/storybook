import { slash } from 'storybook/internal/common';

import { NativeProject, importClosure } from '@storybook/component-meta-typescript';

import type ts from 'typescript';

import {
  type ComponentNames,
  debugExtraction,
  extractComponent,
  extractTemplateScope,
} from './extract-component.ts';
import type { AngularComponentMetaResult } from './types.ts';

export class NativeAngularComponentMetaProject extends NativeProject {
  extract(componentPath: string, names: ComponentNames): AngularComponentMetaResult | undefined {
    return this.withSourceFile(componentPath, (sourceFile) =>
      extractComponent(this.typescript, this.getChecker(), sourceFile, names, (message) =>
        this.debug(message)
      )
    );
  }

  extractTemplateScope(filePath: string): AngularComponentMetaResult[] {
    return (
      this.withSourceFile(filePath, (sourceFile) =>
        extractTemplateScope(this.typescript, this.getChecker(), sourceFile)
      ) ?? []
    );
  }

  // Runs `run` on a file of the program, read from disk as it and the files it imports are now.
  private withSourceFile<T>(
    filePath: string,
    run: (sourceFile: ts.SourceFile) => T
  ): T | undefined {
    if (this.disposed) {
      return undefined;
    }
    const fileName = slash(filePath);
    this.ensureFiles([fileName]);
    this.ensureFresh([fileName]);

    let sourceFile = this.getSourceFile(fileName);
    if (!sourceFile) {
      this.debug(`${fileName} is in no TypeScript program, so nothing was extracted from it`);
      return undefined;
    }
    // Sweeping every file the program has instead costs one stat per project file per component.
    if (this.ensureFresh(importClosure(this.typescript, this.getChecker(), [sourceFile]))) {
      sourceFile = this.getSourceFile(fileName);
      if (!sourceFile) {
        this.debug(`${fileName} left the program while being refreshed`);
        return undefined;
      }
    }
    return run(sourceFile);
  }

  private debug(message: string): void {
    debugExtraction(this.configFileName, message);
  }
}
