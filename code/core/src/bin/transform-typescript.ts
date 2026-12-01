import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'pathe';

import type { TransformOptions } from 'esbuild';

import { resolvePathInStorybookCache } from '../common/utils/resolve-path-in-sb-cache.ts';
import { NODE_TARGET } from '../shared/constants/environments-support.ts';

const require = createRequire(import.meta.url);

const transformOptions: TransformOptions = {
  loader: 'ts',
  target: NODE_TARGET,
  format: 'esm',
  platform: 'neutral',
};

let cacheDirectory: string | undefined;
let cacheKeyPrefix: string | undefined;

// esbuild's output depends only on the source, its version and the options, so a cache hit can skip
// loading esbuild, whose first transform in a process starts its binary.
export function transformTypeScript(source: string): string {
  cacheDirectory ??= resolvePathInStorybookCache('typescript-loader');
  cacheKeyPrefix ??= JSON.stringify([require('esbuild/package.json').version, transformOptions]);
  const key = createHash('sha256').update(cacheKeyPrefix).update('\0').update(source).digest('hex');
  const cacheFile = join(cacheDirectory, `${key}.json`);

  try {
    const { code } = JSON.parse(readFileSync(cacheFile, 'utf-8'));
    if (typeof code === 'string') {
      return code;
    }
  } catch {}

  const { code } = (require('esbuild') as typeof import('esbuild')).transformSync(
    source,
    transformOptions
  );

  // A unique temporary file and a rename keep a concurrent reader from seeing a partial entry.
  const temporaryFile = `${cacheFile}.${process.pid}.${Math.random().toString(36).slice(2)}`;
  try {
    mkdirSync(cacheDirectory, { recursive: true });
    writeFileSync(temporaryFile, JSON.stringify({ code }));
    renameSync(temporaryFile, cacheFile);
  } catch {
    try {
      rmSync(temporaryFile, { force: true });
    } catch {}
  }

  return code;
}
