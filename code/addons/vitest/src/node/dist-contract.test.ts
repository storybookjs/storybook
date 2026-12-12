import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { join } from 'pathe';

const ENTRY = join(import.meta.dirname, '../../dist/node/vitest.js');
const ENTRY_BUILT = existsSync(ENTRY);

describe('test runner process entry', () => {
  it.runIf(process.env.CI)('is built before this suite runs', () => {
    expect(ENTRY_BUILT).toBe(true);
  });

  it.runIf(ENTRY_BUILT)(
    'statically imports only node:module, so every other module loads with the compile cache on',
    () => {
      const staticImports = Array.from(
        readFileSync(ENTRY, 'utf8').matchAll(
          /^(?:import|export)\s(?:[^'"]*?\sfrom\s*)?["']([^"']+)["']/gm
        ),
        ([, specifier]) => specifier
      );

      expect(staticImports).toEqual(['node:module']);
    }
  );
});
