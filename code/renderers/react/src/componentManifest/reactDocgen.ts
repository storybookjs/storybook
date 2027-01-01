import { existsSync } from 'node:fs';
import { dirname, sep } from 'node:path';

import { supportedExtensions } from 'storybook/internal/common';
import { parseModule } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';

import { relative } from 'pathe';
import {
  type Documentation,
  builtinHandlers as docgenHandlers,
  builtinResolvers as docgenResolver,
  makeFsImporter,
  parse,
} from 'react-docgen';
import { dedent } from 'ts-dedent';

import type { ComponentRef } from './getComponentImports.ts';
import { readExportDeclaration } from './exportDeclaration.ts';
import actualNameHandler from './reactDocgen/actualNameHandler.ts';
import { ReactDocgenResolveError } from './reactDocgen/docgenResolver.ts';
import { matchPath } from './resolveComponentPath.ts';
import exportNameHandler from './reactDocgen/exportNameHandler.ts';
import { cached, cachedReadFileSync, cachedResolveImport } from './utils.ts';

export type DocObj = Documentation & {
  actualName: string;
  definedInFile: string;
  exportName?: string;
};

// TODO: None of these are able to be overridden, so `default` is aspirational here.
const defaultHandlers = Object.values(docgenHandlers).map((handler) => handler);
const defaultResolver = new docgenResolver.FindExportedDefinitionsResolver();
const handlers = [...defaultHandlers, actualNameHandler, exportNameHandler];

export function getMatchingDocgen(docgens: DocObj[], component: ComponentRef) {
  if (component.importName === 'default') {
    const defaultExports = docgens.filter((docgen) => docgen.exportName === 'default');
    if (defaultExports.length === 1) {
      return defaultExports[0];
    }
    const names = new Set([component.localImportName, component.componentName].filter(Boolean));
    const matchingName = docgens.find(
      (docgen) =>
        names.has(docgen.actualName) || (docgen.displayName && names.has(docgen.displayName))
    );
    if (matchingName) {
      return matchingName;
    }
  }

  return (
    docgens.find((docgen) =>
      [component.importName, component.localImportName].includes(docgen.exportName)
    ) ??
    docgens.find(
      (docgen) =>
        [component.importName, component.localImportName, component.componentName].includes(
          docgen.displayName
        ) ||
        [component.importName, component.localImportName, component.componentName].includes(
          docgen.actualName
        )
    )
  );
}

// The docs for a component that none is named after: those of the component it wraps, or the first
// ones when its declaration cannot tell which that is.
function getWrappedDocgen(docgens: DocObj[], component: ComponentRef, path: string) {
  const declaration = component.importName
    ? readExportDeclaration(path, component.importName)
    : undefined;
  if (!declaration) {
    return docgens[0];
  }
  return docgens.find(
    ({ actualName, definedInFile }) =>
      !actualName || definedInFile !== path || declaration.builtFrom.has(actualName)
  );
}

export const parseWithReactDocgen = cached(
  (code: string, path: string) => {
    return parse(code, {
      resolver: defaultResolver,
      handlers,
      importer: getReactDocgenImporter(),
      filename: path,
    }) as DocObj[];
  },
  { key: (code, path) => path, name: 'parseWithReactDocgen' }
);

const getExportPaths = cached(
  (code: string, filePath: string) => {
    let program;
    try {
      program = parseModule(code, filePath).program;
    } catch {
      return [];
    }

    const basedir = dirname(filePath);
    return program.body
      .flatMap((statement) =>
        statement.type === 'ExportAllDeclaration'
          ? [statement.source.value]
          : statement.type === 'ExportNamedDeclaration' &&
              !!statement.source &&
              !statement.declaration
            ? [statement.source.value]
            : []
      )
      .map((id) => matchPath(id, filePath))
      .flatMap((id) => {
        try {
          return [cachedResolveImport(id, { basedir })];
        } catch (e) {
          logger.debug(e);
          return [];
        }
      });
  },
  { name: 'getExportPaths' }
);

const gatherDocgensForPath = cached(
  (
    path: string,
    depth: number
  ): {
    docgens: DocObj[];
    errors: { path: string; code: string; name: string; message: string }[];
  } => {
    if (path.includes('node_modules')) {
      return {
        docgens: [],
        errors: [
          {
            path,
            code: '/* File in node_modules */',
            name: 'Component file in node_modules',
            message: dedent`
              Component files in node_modules are not supported.
              The distributed files in node_modules usually don't contain the necessary comments or types needed to analyze component information.
              Configure TypeScript path aliases to map your package name to the source file instead.

              Example (tsconfig.json):
              {
                "compilerOptions": {
                  "baseUrl": ".",
                  "paths": {
                    "@design-system/button": ["src/components/Button.tsx"],
                    "@design-system/*": ["src/components/*"]
                  }
                }
              }

              Then import using:
              import { Button } from '@design-system/button'

              Storybook resolves tsconfig paths automatically.
            `,
          },
        ],
      };
    }

    let code;
    try {
      code = cachedReadFileSync(path, 'utf-8') as string;
    } catch {
      return {
        docgens: [],
        errors: [
          {
            path,
            code: '/* File not found or unreadable */',
            name: 'Component file could not be read',
            message: `Could not read the component file located at "${relative(process.cwd(), path)}".\nPrefer relative imports if possible.`,
          },
        ],
      };
    }

    if (depth > 5) {
      return {
        docgens: [],
        errors: [
          {
            path,
            code,
            name: 'Max re-export depth exceeded',
            message: dedent`
              Traversal stopped after 5 steps while following re-exports starting from this file.
              This usually indicates a deep or circular re-export chain. Try one of the following:
              - Import the component file directly (e.g., src/components/Button.tsx),
              - Reduce the number of re-export hops.
            `,
          },
        ],
      };
    }

    const exportPaths = getExportPaths(code, path).map((p) => gatherDocgensForPath(p, depth + 1));
    const docgens = exportPaths.flatMap((r) => r.docgens);
    const errors = exportPaths.flatMap((r) => r.errors);

    try {
      return {
        docgens: [...parseWithReactDocgen(code, path), ...docgens],
        errors,
      };
    } catch (e) {
      // Babel starts a syntax error with the file name it was given.
      const message = (e instanceof Error ? e.message : String(e)).replaceAll(
        path,
        relative(process.cwd(), path)
      );
      return {
        docgens,
        errors: [
          {
            path,
            code,
            name: 'No component definition found',
            message: dedent`
              ${message}
              You can debug your component file in this playground: https://react-docgen.dev/playground
            `,
          },
          ...errors,
        ],
      };
    }
  },
  { name: 'gatherDocgensWithTrace', key: (filePath) => filePath }
);

export const getReactDocgen = cached(
  (
    path: string,
    component: ComponentRef
  ):
    | { type: 'success'; data: DocObj }
    | { type: 'error'; error: { name: string; message: string } } => {
    const { docgens, errors } = gatherDocgensForPath(path, 0);

    const docgen =
      getMatchingDocgen(docgens, component) ?? getWrappedDocgen(docgens, component, path);

    if (!docgen && errors.length === 0) {
      return {
        type: 'error',
        error: {
          name: 'No component definition found',
          message: dedent`
            File: ${relative(process.cwd(), path)}
            react-docgen could not find the docs of "${component.componentName}" in this file.
          `,
        },
      };
    }

    if (!docgen) {
      const error = {
        name: errors.at(-1)?.name ?? 'No component definition found',
        message: errors
          .map(
            (e) => dedent`
            File: ${relative(process.cwd(), e.path)}
            Error:
            ${e.message}
            Code:
            ${e.code}`
          )
          .join('\n\n'),
      };
      return { type: 'error', error };
    }
    return { type: 'success', data: docgen };
  },
  { name: 'getReactDocgen', key: (path, component) => path + JSON.stringify(component) }
);

export function getReactDocgenImporter() {
  return makeFsImporter((filename, basedir) => {
    const mappedFilenameByPaths = (() => {
      return matchPath(filename, basedir);
    })();

    const result = cachedResolveImport(mappedFilenameByPaths, { basedir });

    if (result.includes(`${sep}react-native${sep}index.js`)) {
      const replaced = result.replace(
        `${sep}react-native${sep}index.js`,
        `${sep}react-native-web${sep}dist${sep}index.js`
      );
      if (existsSync(replaced)) {
        if (supportedExtensions.find((ext) => result.endsWith(ext))) {
          return replaced;
        }
      }
    }
    if (supportedExtensions.find((ext) => result.endsWith(ext))) {
      return result;
    }

    throw new ReactDocgenResolveError(filename);
  });
}
