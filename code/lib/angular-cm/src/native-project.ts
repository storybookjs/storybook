import { slash } from 'storybook/internal/common';

import { type ComparedFiles, NativeProject } from '@storybook/component-meta-typescript';

import { type ComponentNames, debugExtraction, extractComponent } from './extract-component.ts';
import type { AngularComponentMetaResult } from './types.ts';

export class NativeAngularComponentMetaProject extends NativeProject {
  /** `requestFiles` are the other files the request reads: the story that asks and the preview. */
  extract(
    componentPath: string,
    names: ComponentNames,
    requestFiles: string[] = [],
    compared?: ComparedFiles
  ): AngularComponentMetaResult | undefined {
    if (this.disposed) {
      return undefined;
    }
    const fileName = slash(componentPath);
    this.ensureFiles([fileName]);
    this.ensureFresh([fileName]);
    this.refreshImports([fileName, ...requestFiles], compared);

    const sourceFile = this.getSourceFile(fileName);
    if (!sourceFile) {
      this.debug(`${fileName} is in no TypeScript program, so nothing was extracted from it`);
      return undefined;
    }
    return extractComponent(this.typescript, this.getChecker(), sourceFile, names, (message) =>
      this.debug(message)
    );
  }

  private debug(message: string): void {
    debugExtraction(this.configFileName, message);
  }
}
