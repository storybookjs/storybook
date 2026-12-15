import { existsSync, readFileSync, readdirSync } from 'node:fs';

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIST = join(import.meta.dirname, '../dist');
const BUILT = existsSync(join(DIST, 'preview.js'));

describe('addon-a11y dist contract', () => {
  it.runIf(process.env.CI)('is built before this suite runs', () => {
    expect(BUILT).toBe(true);
  });

  it.runIf(BUILT)('loads the expect of storybook/test only where it asserts', () => {
    const staticImport = /\bfrom\s*"storybook\/(internal\/test\/expect|test)"/;
    const staticImporters = readdirSync(DIST, { recursive: true, encoding: 'utf-8' }).filter(
      (file) => file.endsWith('.js') && staticImport.test(readFileSync(join(DIST, file), 'utf-8'))
    );

    expect(staticImporters).toEqual([]);
  });
});
