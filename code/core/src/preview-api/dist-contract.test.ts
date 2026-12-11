import { existsSync, readFileSync } from 'node:fs';

import { dirname, join, normalize } from 'pathe';
import { describe, expect, it } from 'vitest';

const PACKAGE_ROOT = join(import.meta.dirname, '../..');
const { exports: packageExports } = JSON.parse(
  readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf-8')
);

const resolveEntry = (specifier: string) => {
  const target = packageExports[specifier.replace('storybook', '.')];
  return join(PACKAGE_ROOT, typeof target === 'string' ? target : target.default);
};

const PORTABLE_ENTRY = resolveEntry('storybook/internal/preview-api/portable');
const BUILT = existsSync(PORTABLE_ENTRY);

const IMPORTED_PACKAGES = [
  'storybook/internal/client-logger',
  'storybook/internal/core-events',
  'storybook/internal/csf/csf-utils',
  'storybook/internal/preview-errors',
];

const BUNDLED_SOURCES = [
  'node_modules/@ngard/tiny-isequal',
  'node_modules/es-toolkit',
  'node_modules/ts-dedent',
  'src',
  'src/channels',
  'src/client-logger',
  'src/core-events',
  'src/csf',
  'src/docs-tools/shared.ts',
  'src/preview-api/modules/addons',
  'src/preview-api/modules/preview-web',
  'src/preview-api/modules/preview-web/render',
  'src/preview-api/modules/store',
  'src/preview-api/modules/store/csf',
  'src/shared/constants',
];

const SIZE_BUDGET_BYTES = 175_000;

const STATIC_IMPORT_RE = /^(?:import\s*|(?:import|export)\b[^'"`;]*?\bfrom\s*)"([^"]+)"/gm;
// esbuild writes the path of each module it bundles in a comment above that module's code.
const BUNDLED_MODULE_RE = /^\/\/ (?:\.\.[\\/])*((?:src|node_modules)[\\/].+)$/gm;

function toBundledSource(modulePath: string) {
  if (BUNDLED_SOURCES.includes(modulePath)) {
    return modulePath;
  }
  const [packagePath, ...outerPackages] = normalize(modulePath).split('node_modules/').reverse();
  if (outerPackages.length === 0) {
    return dirname(packagePath);
  }
  const [scope, name] = packagePath.split('/');
  return `node_modules/${scope.startsWith('@') ? `${scope}/${name}` : scope}`;
}

function readStaticImportClosure() {
  const files = new Set<string>();
  const importedPackages = new Set<string>();
  const bundledSources = new Set<string>();
  let bytes = 0;

  const queue = [PORTABLE_ENTRY];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (files.has(file)) {
      continue;
    }
    files.add(file);
    const code = readFileSync(file, 'utf-8');
    bytes += Buffer.byteLength(code);

    for (const [, modulePath] of code.matchAll(BUNDLED_MODULE_RE)) {
      bundledSources.add(toBundledSource(modulePath));
    }
    for (const [, specifier] of code.matchAll(STATIC_IMPORT_RE)) {
      if (specifier.startsWith('.')) {
        queue.push(join(dirname(file), specifier));
      } else {
        importedPackages.add(specifier);
        if (specifier.startsWith('storybook/')) {
          queue.push(resolveEntry(specifier));
        }
      }
    }
  }

  return {
    importedPackages: [...importedPackages].sort(),
    bundledSources: [...bundledSources].sort(),
    bytes,
  };
}

describe('the static import closure of storybook/internal/preview-api/portable', () => {
  it.runIf(process.env.CI)('is built before this suite runs', () => {
    expect(BUILT).toBe(true);
  });

  it.runIf(BUILT)('imports only the leaf entries of storybook', () => {
    expect(readStaticImportClosure().importedPackages).toEqual(IMPORTED_PACKAGES);
  });

  it.runIf(BUILT)('bundles only the sources of the story runtime and its leaves', () => {
    expect(readStaticImportClosure().bundledSources).toEqual(BUNDLED_SOURCES);
  });

  it.runIf(BUILT)('stays within its size budget', () => {
    expect(readStaticImportClosure().bytes).toBeLessThan(SIZE_BUDGET_BYTES);
  });
});
