import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { init, parse } from 'es-module-lexer';
import { describe, expect, it } from 'vitest';

const ROOT_ENTRY = join(import.meta.dirname, '../dist/index.js');
const BUILT = existsSync(ROOT_ENTRY);

async function staticPackageImports(entryFile: string) {
  await init;
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (files.has(file)) {
      return;
    }
    files.add(file);
    const [imports] = parse(readFileSync(file, 'utf8'));
    for (const { n: specifier, d: dynamicImportStart } of imports) {
      if (!specifier || dynamicImportStart !== -1) {
        continue;
      }
      if (specifier.startsWith('.')) {
        visit(join(dirname(file), specifier));
      } else {
        packages.add(specifier);
      }
    }
  };
  visit(entryFile);
  return [...packages].sort();
}

describe('@storybook/addon-docs root entry', () => {
  it.runIf(process.env.CI)('is built before this suite runs', () => {
    expect(BUILT).toBe(true);
  });

  it.runIf(BUILT)('statically imports only the preview addon helper', async () => {
    expect(await staticPackageImports(ROOT_ENTRY)).toEqual(['storybook/internal/csf']);
  });
});
