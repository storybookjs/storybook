import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, globSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { Refusal, ROOT, VERIFY_DIR, readJson, writeJson } from './shared.ts';
import { findForeignInstances } from './instances.ts';

export type Build = {
  /** Git blob hash of every file that ends up in a `dist` or is read once at server start. */
  sources: Record<string, string>;
  /** Per package, a stamp of its `dist` files. */
  dist: Record<string, string>;
};

const BUILD_FILE = join(VERIFY_DIR, 'build.json');
const INPUT_PATHS = ['code', 'scripts/build', 'pnpm-lock.yaml'];
const PACKAGE_SOURCE = /^code\/(core|addons|builders|frameworks|lib|presets|renderers)\//;
const SERVER_CONFIG =
  /^code\/\.storybook\/(main|manager|services-preset|open-service-debug-service)\.tsx?$/;
const HOT_RELOADED =
  /\/(template|__mocks__|__tests?__|__testfixtures__|test-support)\/|\.(test|test-d|spec|stories|mock)\.|\.mdx?$/;

const isBuildInput = (path: string) =>
  SERVER_CONFIG.test(path) ||
  path === 'pnpm-lock.yaml' ||
  path.startsWith('scripts/build/') ||
  (PACKAGE_SOURCE.test(path) && !HOT_RELOADED.test(path));

const gitList = (...args: string[]) =>
  execFileSync('git', ['ls-files', '-z', ...args, '--', ...INPUT_PATHS], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean);

function snapshotSources(): Build['sources'] {
  const sources: Build['sources'] = {};
  for (const line of gitList('--stage')) {
    const [meta, path] = line.split('\t');
    if (isBuildInput(path)) {
      sources[path] = meta.split(' ')[1];
    }
  }
  for (const path of gitList('--modified', '--deleted', '--others', '--exclude-standard')) {
    if (!isBuildInput(path)) {
      continue;
    }
    if (!existsSync(join(ROOT, path))) {
      delete sources[path];
      continue;
    }
    const content = readFileSync(join(ROOT, path));
    sources[path] = createHash('sha1')
      .update(`blob ${content.length}\0`)
      .update(content)
      .digest('hex');
  }
  return sources;
}

function snapshotDist(): Build['dist'] {
  const dist: Build['dist'] = {};
  for (const dir of globSync(
    ['code/core/dist', 'code/{addons,builders,frameworks,lib,presets,renderers}/*/dist'],
    { cwd: ROOT }
  )) {
    const hash = createHash('sha1');
    for (const file of globSync('**/*', { cwd: join(ROOT, dir) }).sort()) {
      const { size, mtimeMs, ino } = statSync(join(ROOT, dir, file));
      hash.update(`${file}:${size}:${mtimeMs}:${ino}\n`);
    }
    dist[dir] = hash.digest('hex');
  }
  return dist;
}

const changedKeys = (before: Record<string, string>, after: Record<string, string>) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => before[key] !== after[key]
  );

export function staleness(running: Build) {
  return {
    sources: changedKeys(running.sources, snapshotSources()),
    dist: changedKeys(running.dist, snapshotDist()),
  };
}

/** Compile with NX unless `dist` already matches the sources, and return what was built. */
export function ensureBuild(log: (message: string) => void): Build {
  let sources = snapshotSources();
  const known = readJson<Build>(BUILD_FILE);
  if (known) {
    const drift = staleness(known);
    if (drift.sources.length === 0 && drift.dist.length === 0) {
      return known;
    }
  }

  const [sharing] = findForeignInstances().filter((instance) => instance.sameCheckout);
  if (sharing) {
    throw new Refusal(
      `Storybook ${sharing.url} (pid ${sharing.pid}) runs from this checkout, and compiling would replace the files it runs from.`,
      `Verify in a worktree. Commit your change, then: git worktree add --detach ../storybook-verify-${process.pid} HEAD && cd ../storybook-verify-${process.pid} && pnpm install`
    );
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    log('compiling with nx');
    const result = spawnSync('pnpm', ['exec', 'nx', 'run-many', '-t', 'compile'], {
      cwd: ROOT,
      env: { ...process.env, NX_DAEMON: 'false' },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (result.status !== 0) {
      throw new Refusal(
        `The compile failed:\n${`${result.stdout}${result.stderr}`.trim().split('\n').slice(-40).join('\n')}`,
        'Fix the compile error, then run launch again.'
      );
    }
    const after = snapshotSources();
    if (changedKeys(sources, after).length === 0) {
      const build = { sources, dist: snapshotDist() };
      writeJson(BUILD_FILE, build);
      return build;
    }
    sources = after;
  }
  throw new Refusal(
    'The sources kept changing while they compiled.',
    'Wait until nothing edits this checkout, then run launch again.'
  );
}
