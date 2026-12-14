import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { afterAll, beforeAll, expect, it } from 'vitest';

import { build } from 'esbuild';
import { join } from 'pathe';

import { getNodeExecArgs } from './nodeArgs.ts';
import { getManagerConditions, parseConditionsFromArgs } from './nodeConditions.ts';

it('returns an empty array when no conditions flags are present', () => {
  expect(parseConditionsFromArgs([])).toEqual([]);
});

it('reads the value following --conditions', () => {
  expect(parseConditionsFromArgs(['--conditions', '@app/src'])).toEqual(['@app/src']);
});

it('reads the value following -C', () => {
  expect(parseConditionsFromArgs(['-C', '@app/src'])).toEqual(['@app/src']);
});

it('ignores unrelated flags', () => {
  expect(parseConditionsFromArgs(['--max-old-space-size', '4096'])).toEqual([]);
});

it('collects repeated flags in first-seen order', () => {
  expect(parseConditionsFromArgs(['--conditions', 'first', '-C', 'second'])).toEqual([
    'first',
    'second',
  ]);
});

it('dedupes repeated condition values', () => {
  expect(parseConditionsFromArgs(['--conditions', '@app/src', '-C', '@app/src'])).toEqual([
    '@app/src',
  ]);
});

it('ignores a trailing flag with no following value', () => {
  expect(parseConditionsFromArgs(['--conditions'])).toEqual([]);
});

it('keeps the default conditions when no custom conditions are given', () => {
  expect(getManagerConditions([])).toEqual(['browser', 'module', 'default']);
});

it('puts custom conditions before the default ones', () => {
  expect(getManagerConditions(['--conditions', 'a', '-C', 'b'])).toEqual([
    'a',
    'b',
    'browser',
    'module',
    'default',
  ]);
});

let fixtureDir: string;

beforeAll(async () => {
  fixtureDir = await mkdtemp(join(tmpdir(), 'sb-conditions-'));
  const packageDir = join(fixtureDir, 'node_modules', '@app', 'pkg');
  await mkdir(packageDir, { recursive: true });
  await writeFile(
    join(packageDir, 'package.json'),
    JSON.stringify({
      name: '@app/pkg',
      exports: {
        '.': { '@app/src': './src.js', '@other/src': './other.js', default: './fallback.js' },
      },
    })
  );
  await writeFile(join(packageDir, 'src.js'), "export default 'src';");
  await writeFile(join(packageDir, 'other.js'), "export default 'other';");
  await writeFile(join(packageDir, 'fallback.js'), "export default 'fallback';");
  await writeFile(
    join(fixtureDir, 'entry.js'),
    "import value from '@app/pkg'; globalThis.v = value;"
  );
});

afterAll(() => rm(fixtureDir, { recursive: true, force: true }));

const resolvedExport = async (execArgv: string[], nodeOptions: string) => {
  const result = await build({
    entryPoints: [join(fixtureDir, 'entry.js')],
    bundle: true,
    write: false,
    format: 'esm',
    conditions: getManagerConditions(getNodeExecArgs(execArgv, nodeOptions)),
  });
  return result.outputFiles[0].text.match(/"(src|other|fallback)"/)?.[1];
};

it('resolves the fallback export without custom conditions', async () => {
  expect(await resolvedExport([], '')).toBe('fallback');
});

it('resolves a package export through a --conditions CLI flag', async () => {
  expect(await resolvedExport(['--conditions', '@app/src'], '')).toBe('src');
});

it('resolves a package export through a double-quoted NODE_OPTIONS value', async () => {
  expect(await resolvedExport([], '--conditions="@app/src"')).toBe('src');
});

it('resolves repeated conditions in the order given', async () => {
  expect(await resolvedExport(['-C', '@app/src'], '--conditions=@other/src')).toBe('src');
});
