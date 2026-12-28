import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { discoverProjects } from './registry.ts';

let root: string;
const index = { v: 5 as const, entries: {} };

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'federation-')));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

it('indexes each Storybook once through nested groups and overlapping globs', async () => {
  await mkdir(join(root, 'packages/other'), { recursive: true });
  for (const name of ['packages/group', 'apps/shop']) {
    await mkdir(join(root, name, '.storybook'), { recursive: true });
    await writeFile(join(root, name, '.storybook/main.ts'), 'export default {}');
  }
  const inspect = vi.fn(async (dir: string) =>
    dir === join(root, 'packages/group')
      ? { projects: ['../../apps/shop'] }
      : { projects: [], index }
  );
  const projects = await discoverProjects(root, ['packages/*', 'apps/*'], inspect);
  expect(inspect).toHaveBeenCalledTimes(2);
  expect(projects).toEqual([
    {
      id: 'shop',
      title: 'shop',
      root: join(root, 'apps/shop'),
      paths: [['group', 'shop'], ['shop']],
      index,
    },
  ]);
});

it('stops recursion at ancestors and leaves static projects opaque', async () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  await mkdir(join(root, 'shop'));
  await mkdir(join(root, 'published'));
  const inspect = vi.fn(async () => ({
    projects: ['..', { id: 'published', staticDir: '../published' }],
    index,
  }));
  const projects = await discoverProjects(
    root,
    [{ id: 'Store', root: 'shop', title: 'Shop' }],
    inspect
  );
  expect(projects).toMatchObject([
    { id: 'store', title: 'Shop' },
    { id: 'published', staticDir: join(root, 'published') },
  ]);
  expect(inspect).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('cyclic'));
});

it('rejects duplicate implicit project names from different directories', async () => {
  for (const name of ['one/shop', 'two/shop']) await mkdir(join(root, name), { recursive: true });
  await expect(
    discoverProjects(root, ['one/shop', 'two/shop'], async () => ({ projects: [], index }))
  ).rejects.toThrow('Duplicate project ID');
});
