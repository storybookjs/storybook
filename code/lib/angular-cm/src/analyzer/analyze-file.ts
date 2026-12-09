import { dirname, resolve } from 'node:path';

import { logger } from 'storybook/internal/node-logger';

import type * as tsModule from 'typescript';
import type { DocgenTypeChecker, DocgenTypeScript } from '@storybook/component-meta-typescript';

import type { Class, Directive, Injectable, Pipe, Property } from '../types.ts';
import type { AngularFileMeta } from '../types.ts';
import type { AnalyzerContext } from './context.ts';
import type { DocumentedClassKind } from './members.ts';
import { collectClassMembers } from './class-members.ts';
import { type ComponentMetadata, readComponentDeclaration } from './component-declaration.ts';
import {
  decoratorObjectArg,
  getDecorators,
  objectProperty,
  resolveReference,
  stringOption,
} from './decorators.ts';
import { getJsDocDescription, hasJsDocTag } from './jsdoc.ts';
import { TypeIndex } from './type-index.ts';

/** A context over one source file; shared between the file's analysis and its argTypes extraction. */
export function analyzerContext(
  ts: DocgenTypeScript,
  sourceFile: tsModule.SourceFile,
  checker: DocgenTypeChecker
): AnalyzerContext {
  return { ts, checker, types: new TypeIndex(ts, checker), sourceFile };
}

export function analyzeSourceFile(
  ts: DocgenTypeScript,
  sourceFile: tsModule.SourceFile,
  checker: DocgenTypeChecker,
  context: AnalyzerContext = analyzerContext(ts, sourceFile, checker)
): AngularFileMeta {
  const ctx = context;
  const meta: AngularFileMeta = {
    components: [],
    directives: [],
    pipes: [],
    injectables: [],
    classes: [],
    miscellaneous: { typealiases: [], enumerations: [] },
  };

  for (const statement of sourceFile.statements) {
    if (ts.isEnumDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      ctx.types.addDeclaration(statement);
      continue;
    }
    if (!ts.isClassDeclaration(statement) || !statement.name) {
      continue;
    }
    if (hasJsDocTag(ts, statement, 'ignore')) {
      logger.debug(`[angular-cm] ${statement.name.text} left out of docgen: tagged @ignore`);
      continue;
    }
    const kind = classify(ctx, statement);
    if (kind === 'ngmodule') {
      logger.debug(`[angular-cm] ${statement.name.text} left out of docgen: an @NgModule`);
      continue;
    }
    if (kind === 'class' && sourceFile.isDeclarationFile) {
      logger.debug(
        `[angular-cm] ${statement.name.text} left out of docgen: a declaration-file class with no compiled ɵcmp`
      );
      continue;
    }
    const name = statement.name.text;
    const file = sourceFile.fileName;
    const members = collectClassMembers(ctx, statement, kind);
    const common = { file };

    if (kind === 'component' || kind === 'directive') {
      const { selector, standalone, projectsContent } = componentMetadata(ctx, statement, kind);
      const record: Directive &
        typeof common & { selector?: string; standalone?: boolean; projectsContent?: boolean } = {
        name,
        type: kind,
        ...(selector === undefined ? {} : { selector }),
        ...(standalone === undefined ? {} : { standalone }),
        ...(projectsContent === undefined ? {} : { projectsContent }),
        inputsClass: members.inputs,
        outputsClass: members.outputs,
        propertiesClass: members.properties,
        methodsClass: members.methods,
        ...getJsDocDescription(ts, statement, false),
        ...common,
      };
      (kind === 'component' ? meta.components : meta.directives).push(record);
    } else if (kind === 'pipe') {
      const record: Pipe & typeof common = {
        name,
        ngname: pipeName(ctx, statement) ?? name,
        type: 'pipe',
        properties: members.properties,
        methods: members.methods,
        ...common,
      };
      meta.pipes.push(record);
    } else if (kind === 'injectable') {
      const record: Injectable & typeof common = {
        name,
        type: 'injectable',
        properties: members.properties,
        methods: members.methods,
        ...common,
      };
      meta.injectables.push(record);
    } else {
      // A plain class keeps its IO split out too; the extractor ignores the extra arrays.
      const record: Class &
        typeof common & { inputsClass?: Property[]; outputsClass?: Property[] } = {
        name,
        type: 'class',
        properties: members.properties,
        methods: members.methods,
        ...(members.inputs.length ? { inputsClass: members.inputs } : {}),
        ...(members.outputs.length ? { outputsClass: members.outputs } : {}),
        ...common,
      };
      meta.classes.push(record);
    }
  }

  meta.miscellaneous = ctx.types.toMiscellaneous();
  return meta;
}

type ClassKind = DocumentedClassKind | 'ngmodule';

const KNOWN_DECORATORS: Record<string, ClassKind> = {
  Component: 'component',
  Directive: 'directive',
  Pipe: 'pipe',
  Injectable: 'injectable',
  NgModule: 'ngmodule',
};

const classify = (ctx: AnalyzerContext, node: tsModule.ClassDeclaration): ClassKind => {
  for (const decorator of getDecorators(ctx, node)) {
    const kind = KNOWN_DECORATORS[decorator.name];
    if (kind) {
      return kind;
    }
  }
  return readComponentDeclaration(ctx, node) ? 'component' : 'class';
};

const componentMetadata = (
  ctx: AnalyzerContext,
  node: tsModule.ClassDeclaration,
  kind: 'component' | 'directive'
): ComponentMetadata => {
  const declared = readComponentDeclaration(ctx, node);
  if (declared) {
    return declared;
  }
  const metadata = decoratorObjectArg(ctx, node, kind === 'component' ? 'Component' : 'Directive');
  return {
    selector: metadata && decoratorSelector(ctx, metadata),
    standalone: metadata && decoratorStandalone(ctx, metadata),
    ...(kind === 'component' && metadata && { projectsContent: decoratorContent(ctx, metadata) }),
  };
};

// Whether the template of a component's decorator, written in it or in the file its `templateUrl`
// names, has an `<ng-content>`.
const decoratorContent = (
  ctx: AnalyzerContext,
  metadata: tsModule.ObjectLiteralExpression
): boolean | undefined => {
  const text = (name: string) => {
    const property = objectProperty(ctx, metadata, name);
    const value = property && resolveReference(ctx, property);
    return value && ctx.ts.isStringLiteralLike(value) ? value.text : undefined;
  };
  const url = text('templateUrl');
  const template =
    text('template') ??
    (url === undefined
      ? undefined
      : ctx.ts.sys?.readFile(resolve(dirname(metadata.getSourceFile().fileName), url)));
  return template === undefined ? undefined : /<ng-content[\s/>]/.test(template);
};

const decoratorSelector = (
  ctx: AnalyzerContext,
  metadata: tsModule.ObjectLiteralExpression
): string | undefined => {
  const selector = objectProperty(ctx, metadata, 'selector');
  const value = selector && resolveReference(ctx, selector);
  return value && ctx.ts.isStringLiteralLike(value) ? value.text : undefined;
};

const decoratorStandalone = (
  ctx: AnalyzerContext,
  metadata: tsModule.ObjectLiteralExpression
): boolean | undefined => {
  let standalone: boolean | undefined = true;

  for (const property of metadata.properties) {
    if (ctx.ts.isSpreadAssignment(property)) {
      standalone = undefined;
      continue;
    }
    if (ctx.ts.isComputedPropertyName(property.name)) {
      standalone = undefined;
      continue;
    }
    if (ctx.ts.isShorthandPropertyAssignment(property)) {
      if (property.name.text === 'standalone') {
        standalone = undefined;
      }
      continue;
    }
    if (
      !ctx.ts.isPropertyAssignment(property) ||
      (!ctx.ts.isIdentifier(property.name) && !ctx.ts.isStringLiteralLike(property.name)) ||
      property.name.text !== 'standalone'
    ) {
      continue;
    }

    const value = resolveReference(ctx, property.initializer);
    standalone =
      value?.kind === ctx.ts.SyntaxKind.TrueKeyword
        ? true
        : value?.kind === ctx.ts.SyntaxKind.FalseKeyword
          ? false
          : undefined;
  }

  return standalone;
};

const pipeName = (ctx: AnalyzerContext, node: tsModule.ClassDeclaration): string | undefined => {
  const metadata = decoratorObjectArg(ctx, node, 'Pipe');
  return metadata && stringOption(ctx, metadata, 'name');
};
