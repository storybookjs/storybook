import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const PACKAGE_ROOT = join(import.meta.dirname, '..');
const DTS_ARTIFACT = join(PACKAGE_ROOT, 'dist/index.d.ts');
const CONSUMER_PROJECT = join(PACKAGE_ROOT, '__testfixtures__/dist-contract');
const CONSUMER_FIXTURES = [
  'typescript-array-spread.ts',
  'typescript-nested-extends.ts',
  'javascript-array-spread.js',
  'javascript-nested-extends.js',
];
const TYPESCRIPT = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const TYPESCRIPT_5 = createRequire(import.meta.url).resolve('typescript-5/bin/tsc');
const DTS_BUILT = existsSync(DTS_ARTIFACT);
// tsc takes 30s+ on loaded Windows CI runners, so use a fixed generous timeout.
const compileTimeoutMs = 90_000;

describe('ESLint plugin declaration contract', () => {
  it.runIf(process.env.CI)('is built before this suite runs', () => {
    expect(DTS_BUILT).toBe(true);
  });

  it.runIf(DTS_BUILT).each([
    ['the workspace compiler', TYPESCRIPT],
    ['TypeScript 5.9.3', TYPESCRIPT_5],
  ])(
    'compiles ESLint 9 flat config consumers in TypeScript and checked JavaScript with %s',
    async (_, tsc) => {
      const { status, stdout } = spawnSync(
        process.execPath,
        [tsc, '--project', CONSUMER_PROJECT, '--listFiles', '--pretty', 'false'],
        { cwd: PACKAGE_ROOT, encoding: 'utf-8' }
      );

      expect(status, stdout).toBe(0);

      // The consumers resolve the published declarations and ESLint 9, not source or ESLint 8.
      const files = stdout.split(/\r?\n/);
      for (const file of [
        'eslint-plugin/dist/index.d.ts',
        ...CONSUMER_FIXTURES.map((fixture) => `dist-contract/${fixture}`),
      ]) {
        expect(files.filter((listed) => listed.endsWith(file))).toHaveLength(1);
      }
      const configApi = files.filter((listed) => listed.endsWith('/lib/types/config-api.d.ts'));
      expect(configApi).toHaveLength(1);
      const { name, version } = JSON.parse(
        await readFile(join(configApi[0], '../../../package.json'), 'utf-8')
      );
      expect(`${name}@${version}`).toMatch(/^eslint@9\./);
    },
    compileTimeoutMs
  );
});
