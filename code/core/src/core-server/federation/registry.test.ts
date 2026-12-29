import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { createWorkspaceIndexer, discoverProjects } from './registry.ts';

vi.mock('node:os', async (importOriginal) => {
  const os = await importOriginal<typeof import('node:os')>();
  return { ...os, availableParallelism: vi.fn(os.availableParallelism) };
});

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
      id: 'apps--shop',
      title: 'shop',
      root: join(root, 'apps/shop'),
      paths: [['packages--group', 'apps--shop'], ['apps--shop']],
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

it('distinguishes same-name projects using paths relative to the outer workspace', async () => {
  for (const name of ['one/shop', 'two/shop']) await mkdir(join(root, name), { recursive: true });
  const projects = await discoverProjects(root, ['one/shop', 'two/shop'], async () => ({
    projects: [],
    index,
  }));
  expect(projects).toMatchObject([
    { id: 'one--shop', title: 'shop' },
    { id: 'two--shop', title: 'shop' },
  ]);
});

it('uses an explicit project ID even when the glob and a nested group find it first', async () => {
  await mkdir(join(root, 'apps/shop/.storybook'), { recursive: true });
  await writeFile(join(root, 'apps/shop/.storybook/main.ts'), 'export default {}');
  const inspect = vi.fn(async (dir: string) =>
    dir === join(root, 'apps') ? { projects: ['shop'] } : { projects: [], index }
  );
  const projects = await discoverProjects(
    root,
    ['apps', 'apps/*', { id: 'store', root: 'apps/shop', title: 'Store' }],
    inspect
  );
  expect(projects).toMatchObject([{ id: 'store', title: 'Store' }]);
  expect(inspect).toHaveBeenCalledTimes(2);
});

it('keeps depth-first order when independent workers finish out of order', async () => {
  for (const name of ['group', 'shop', 'last', 'group/child']) {
    await mkdir(join(root, name));
  }
  const { promise, resolve } = Promise.withResolvers<void>();
  const finished: string[] = [];
  const inspect = vi.fn(async (dir: string) => {
    if (dir === join(root, 'group')) await promise;
    if (dir === join(root, 'last')) resolve();
    finished.push(dir);
    return { projects: dir === join(root, 'group') ? ['child', '../shop'] : [], index };
  });
  const projects = await discoverProjects(
    root,
    ['group', 'shop', 'last'],
    createWorkspaceIndexer(2, inspect)
  );
  expect(finished.slice(0, 2)).toEqual([join(root, 'shop'), join(root, 'last')]);
  expect(projects.map((p) => p.id)).toEqual(['group', 'group--child', 'shop', 'last']);
  expect(projects[2].paths).toEqual([['group', 'shop'], ['shop']]);
  expect(inspect).toHaveBeenCalledTimes(4);
});

it('shares in-flight inspections and bounds work across nested groups', async () => {
  for (const name of ['a', 'b', 'shared', 'one', 'two']) await mkdir(join(root, name));
  const gate = Promise.withResolvers<void>();
  let active = 0;
  let peak = 0;
  const inspect = vi.fn(async (dir: string) => {
    peak = Math.max(peak, ++active);
    try {
      if (dir === join(root, 'a')) return { projects: ['../shared', '../one'] };
      if (dir === join(root, 'b')) return { projects: ['../shared', '../two'] };
      await gate.promise;
      return { projects: [], index };
    } finally {
      active--;
    }
  });
  const discovery = discoverProjects(root, ['a', 'b'], createWorkspaceIndexer(2, inspect));
  await vi.waitFor(() => expect(active).toBe(2));
  gate.resolve();
  const projects = await discovery;
  expect(peak).toBe(2);
  expect(projects.map((p) => p.id)).toEqual(['shared', 'one', 'two']);
  expect(projects[0].paths).toEqual([
    ['a', 'shared'],
    ['b', 'shared'],
  ]);
  expect(inspect).toHaveBeenCalledTimes(5);
});

it.each([
  [1, 1],
  [3, 1],
  [10, 5],
  [17, 8],
])('with %i available CPUs, defaults to %i workers', async (cpus, expected) => {
  vi.mocked(availableParallelism).mockReturnValueOnce(cpus);
  const gate = Promise.withResolvers<void>();
  const inspect = vi.fn(async () => {
    await gate.promise;
    return { projects: [], index };
  });
  const enqueue = createWorkspaceIndexer(undefined, inspect);
  const jobs = Array.from({ length: expected + 1 }, (_, i) => enqueue(String(i)));
  await new Promise<void>((resolve) => setImmediate(resolve));
  const started = inspect.mock.calls.length;
  gate.resolve();
  await Promise.all(jobs);
  expect(started).toBe(expected);
});

it('releases the only worker before visiting child projects', async () => {
  await mkdir(join(root, 'group', 'child'), { recursive: true });
  const inspect = createWorkspaceIndexer(1, async (dir) =>
    dir === join(root, 'group') ? { projects: ['child'] } : { projects: [], index }
  );
  expect(await discoverProjects(root, ['group'], inspect)).toMatchObject([{ id: 'group--child' }]);
});

it('aborts other workers on startup failure and skips queued inspections', async () => {
  const names = ['broken', 'slow', 'queued', 'last'];
  for (const name of names) await mkdir(join(root, name));
  const slow = Promise.withResolvers<void>();
  const aborted = vi.fn();
  const inspect = vi.fn(async (dir: string, signal?: AbortSignal) => {
    if (dir === join(root, 'broken')) {
      await slow.promise;
      throw new Error('bad config');
    }
    slow.resolve();
    await new Promise<void>((resolve) =>
      signal?.addEventListener(
        'abort',
        () => {
          aborted();
          resolve();
        },
        { once: true }
      )
    );
    return { projects: [], index };
  });
  await expect(discoverProjects(root, names, createWorkspaceIndexer(2, inspect))).rejects.toThrow(
    'bad config'
  );
  expect(aborted).toHaveBeenCalled();
  expect(inspect).not.toHaveBeenCalledWith(join(root, 'last'), expect.anything());
});

it.each([0, -1, 1.5, Infinity, NaN])('rejects invalid index concurrency %s', (value) => {
  expect(() => createWorkspaceIndexer(value)).toThrow('federation.indexConcurrency');
});

it('skips canceled refreshes in the queue without canceling other projects', async () => {
  const gate = Promise.withResolvers<void>();
  const controller = new AbortController();
  const inspect = vi.fn(async (dir: string) => {
    if (dir === 'first') await gate.promise;
    return { projects: [], index };
  });
  const enqueue = createWorkspaceIndexer(1, inspect);
  const first = enqueue('first');
  const canceled = enqueue('closed', controller.signal);
  const next = enqueue('next');
  controller.abort();
  gate.resolve();
  await expect(canceled).rejects.toMatchObject({ name: 'AbortError' });
  await Promise.all([first, next]);
  expect(inspect.mock.calls.map(([dir]) => dir)).toEqual(['first', 'next']);
});

it('prioritizes a queued deep link without creating work or exceeding the limit', async () => {
  const gate = Promise.withResolvers<void>();
  const started: string[] = [];
  const enqueue = createWorkspaceIndexer(1, async (root) => {
    started.push(root);
    if (root === 'first') await gate.promise;
    return { projects: [], index };
  });
  const jobs = ['first', 'second', 'target'].map((id) => enqueue(id, undefined, id));
  expect(enqueue.prioritize('../unknown')).toBeUndefined();
  expect(enqueue.prioritize('target')).toBe(jobs[2]);
  expect(started).toEqual(['first']);
  gate.resolve();
  await Promise.all(jobs);
  expect(started).toEqual(['first', 'target', 'second']);
});

it('publishes ready siblings during discovery, including failures, without duplicating nested indexes', async () => {
  for (const name of ['group', 'broken', 'shop']) await mkdir(join(root, name));
  const gate = Promise.withResolvers<void>();
  const inspect = vi.fn(async (dir: string) => {
    if (dir === join(root, 'group')) {
      await gate.promise;
      return { projects: ['../shop'] };
    }
    if (dir === join(root, 'broken')) throw new Error('bad config');
    return { projects: [], index };
  });
  const publish = vi.fn(async () => {});
  const pending = discoverProjects(root, ['group', 'broken', 'shop'], inspect, {
    signal: new AbortController().signal,
    publish,
  });
  await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({ id: 'shop', index }), [2]);
  expect(publish).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'broken', failure: expect.stringContaining('bad config') }),
    [1]
  );
  gate.resolve();
  await pending;
  expect(publish).toHaveBeenCalledTimes(2);
  expect(inspect).toHaveBeenCalledTimes(3);
});

it('preserves titles and generates stable, distinct IDs for unusual directory names', async () => {
  const names = ['UI_Kit', 'steg-egen-næring', '日本語', 'local', 'my app', 'my.app', 'my-app'];
  for (const name of names) {
    await mkdir(join(root, name, '.storybook'), { recursive: true });
    await writeFile(join(root, name, '.storybook/main.ts'), 'export default {}');
  }
  const inspect = async () => ({ projects: [], index });
  const projects = await discoverProjects(root, ['*'], inspect);
  const ids = Object.fromEntries(projects.map(({ title, id }) => [title, id]));
  expect(Object.keys(ids).sort()).toEqual([...names].sort());
  expect(ids.UI_Kit).toBe('ui_kit');
  expect(ids['my-app']).toBe('my-app');
  expect(new Set(Object.values(ids)).size).toBe(names.length);
  for (const id of Object.values(ids)) {
    expect(id).toMatch(/^[a-z0-9][a-z0-9_-]*$/);
    expect(id).not.toBe('local');
  }
  const [single] = await discoverProjects(root, ['steg-egen-næring'], inspect);
  expect(single.id).toBe(ids[single.title]);
});

it('isolates invalid and repeated explicit IDs during progressive discovery', async () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  const publish = vi.fn(async () => {});
  await mkdir(join(root, 'good'));
  const inspect = vi.fn(async () => ({ projects: [], index }));
  const projects = await discoverProjects(
    root,
    [
      { id: 'local', root: 'bad' },
      { id: 'broken id', staticDir: 'dist' },
      { id: 'UI', root: 'good' },
      { id: 'ui', root: 'duplicate' },
    ],
    inspect,
    { signal: new AbortController().signal, publish }
  );
  expect(projects.map((p) => p.id)).toEqual(['ui']);
  expect(publish).toHaveBeenCalledTimes(4);
  expect(publish).toHaveBeenCalledWith(
    expect.objectContaining({
      failure: 'Duplicate project ID "ui"',
      id: expect.not.stringMatching(/^ui$/),
    }),
    expect.any(Array)
  );
  expect(inspect).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(3);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('Invalid project ID "local"'));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('Duplicate project ID "ui"'));
  await expect(discoverProjects(root, [{ id: 'local', root: 'good' }], inspect)).rejects.toThrow(
    'Invalid project ID'
  );
});

it('keeps published routes and unrelated descendants when nested project IDs conflict', async () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  for (const name of ['first/shop/child', 'second/shop']) {
    await mkdir(join(root, name), { recursive: true });
  }
  const ready = Promise.withResolvers<void>();
  const inspect = async (dir: string) => {
    if (dir === join(root, 'first')) {
      await ready.promise;
      return {
        projects: [
          { id: 'shop', root: 'shop' },
          { id: 'alias', root: '../second/shop' },
        ],
      };
    }
    if (dir === join(root, 'second')) return { projects: [{ id: 'shop', root: 'shop' }] };
    return { index, projects: dir === join(root, 'first/shop') ? ['child'] : [] };
  };
  const published: string[] = [];
  const projects = await discoverProjects(root, ['first', 'second'], inspect, {
    signal: new AbortController().signal,
    publish: async (project) => {
      published.push(project.id);
      if (project.id === 'shop') ready.resolve();
    },
  });
  expect(published).toContain('first--shop--child');
  expect(new Set(published).size).toBe(4);
  expect(projects).toMatchObject([
    { id: 'first--shop--child', paths: [['first', 'shop', 'first--shop--child']] },
    { id: 'shop', root: join(root, 'second/shop'), paths: [['second', 'shop']] },
  ]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('Duplicate project ID "shop"'));
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('Conflicting project IDs "shop" and "alias"')
  );
});
