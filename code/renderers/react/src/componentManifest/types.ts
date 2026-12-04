import type { DeclarationDocs } from 'storybook/internal/common';
import type { ComponentImportRef } from 'storybook/internal/csf-tools';

import type ts from 'typescript';

export type ComponentRef = ComponentImportRef & {
  // The docs in the docblock on the component's declaration, read from source. Set on the component
  // and the subcomponents that a story file documents.
  jsDoc?: DeclarationDocs;
  /**
   * The file the story file's import resolves to, which names the package in the import lines. The
   * engines can document another file: the one core's resolver finds the component declared in.
   */
  path?: string;
  isPackage: boolean;
  /** Minimum JSX nesting depth where this component first appears (1 = outermost JSX element). */
  jsxDepth?: number;
  reactDocgen?: ReturnType<typeof import('./reactDocgen').getReactDocgen>;
  reactDocgenTypescript?: import('./reactDocgenTypescript').ComponentDocWithExportName;
  reactComponentMeta?: import('./componentMeta/componentMetaExtractor').ComponentDoc;
  reactDocgenTypescriptError?: { name: string; message: string };
};

export interface ResolvedComponentTarget {
  componentRef: ComponentRef;
  propsType: ts.Type;
  symbol: ts.Symbol;
  // Types from a generic function's declaration. The prop list stays on `propsType`.
  propTypeOverrides?: ReadonlyMap<string, ts.Type>;
}
