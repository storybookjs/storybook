import { describe, expect, it } from 'vitest';

import {
  type FileSnapshotCache,
  ProjectFileTracker,
  filterSourceFilePaths,
} from './ProjectFileTracker.ts';

describe('filterSourceFilePaths', () => {
  it('drops files under a node_modules directory', () => {
    expect(
      filterSourceFilePaths([
        '/repo/src/Button.tsx',
        '/repo/node_modules/react/index.d.ts',
        'node_modules/csstype/index.d.ts',
      ])
    ).toEqual(['/repo/src/Button.tsx']);
  });

  it('keeps a source directory that merely starts with `node_modules`', () => {
    // A substring test would drop these, leaving their components without metadata and without a
    // watcher, so an edit would never invalidate.
    expect(
      filterSourceFilePaths(['/repo/src/node_modules-tools/Tag.tsx', '/repo/my_node_modules/a.ts'])
    ).toEqual(['/repo/src/node_modules-tools/Tag.tsx', '/repo/my_node_modules/a.ts']);
  });

  it('normalizes Windows separators', () => {
    expect(filterSourceFilePaths(['C:\\repo\\src\\Button.tsx'])).toEqual([
      'C:/repo/src/Button.tsx',
    ]);
    expect(filterSourceFilePaths(['C:\\repo\\node_modules\\react\\index.d.ts'])).toEqual([]);
  });
});

describe('ProjectFileTracker path keys', () => {
  const createTracker = () => {
    const snapshots: FileSnapshotCache<string> = new Map();
    const tracker = new ProjectFileTracker<string>(
      {
        sys: {
          fileExists: () => true,
          readFile: () => 'export const Tag = () => null;',
          getModifiedTime: () => new Date(1000),
        },
      },
      { fileNames: ['C:/repo/Tag.tsx'] },
      snapshots,
      (text) => text
    );
    return { tracker, snapshots };
  };

  it('reads a backslash path out of the cache a forward-slash path filled', () => {
    // TypeScript asks with forward slashes; watcher events and Storybook story paths can arrive with
    // backslashes. Both have to land on one entry or a rewrite is served from a stale snapshot.
    const { tracker, snapshots } = createTracker();

    tracker.getSnapshot('C:/repo/Tag.tsx');
    expect([...snapshots.keys()]).toEqual(['C:/repo/Tag.tsx']);

    tracker.getSnapshot('C:\\repo\\Tag.tsx');
    expect([...snapshots.keys()]).toEqual(['C:/repo/Tag.tsx']);
  });

  it('invalidates a forward-slash snapshot from a backslash change event', () => {
    const { tracker, snapshots } = createTracker();

    tracker.getSnapshot('C:/repo/Tag.tsx');
    const before = tracker.getScriptVersion('C:/repo/Tag.tsx');

    tracker.onFilesChanged([{ filePath: 'C:\\repo\\Tag.tsx', type: 'changed' }], () => true);

    expect(snapshots.has('C:/repo/Tag.tsx')).toBe(false);
    // The edit counter is what moves here: the mtime is pinned, so a version derived from mtime
    // alone would be unchanged and the DocumentRegistry would keep serving the old AST.
    expect(tracker.getScriptVersion('C:\\repo\\Tag.tsx')).not.toBe(before);
  });
});

describe('ProjectFileTracker on-demand roots', () => {
  const sys = {
    fileExists: () => true,
    readFile: () => 'export {};',
    getModifiedTime: () => new Date(1000),
  };
  const createTracker = (
    findAmbientFiles: (fileNames: string[]) => string[] | undefined,
    parseFileNames = () => ['/repo/a.ts', '/repo/global.d.ts', '/repo/Button.tsx']
  ) => {
    const commandLine = { fileNames: parseFileNames() };
    const tracker = new ProjectFileTracker<string>(
      { sys },
      commandLine,
      new Map(),
      (text) => text,
      () => ({ fileNames: parseFileNames() }),
      findAmbientFiles
    );
    return { tracker, commandLine };
  };

  it('roots the program at the ambient files and the requested files', () => {
    const { tracker, commandLine } = createTracker(() => ['/repo/global.d.ts']);
    expect(tracker.getScriptFileNames()).toEqual(['/repo/global.d.ts']);

    const before = tracker.getProjectVersion();
    tracker.ensureFiles(['/repo/Button.tsx']);

    expect(tracker.getScriptFileNames()).toEqual(['/repo/global.d.ts', '/repo/Button.tsx']);
    expect(tracker.getProjectVersion()).not.toBe(before);
    // The tsconfig's own file list still decides which project a file belongs to.
    expect(commandLine.fileNames).toEqual(['/repo/a.ts', '/repo/global.d.ts', '/repo/Button.tsx']);
  });

  it('roots the program at the whole tsconfig when the ambient files are unknown', () => {
    const { tracker } = createTracker(() => undefined);
    tracker.ensureFiles(['/repo/Button.tsx']);

    expect(tracker.getScriptFileNames()).toEqual([
      '/repo/a.ts',
      '/repo/global.d.ts',
      '/repo/Button.tsx',
    ]);
  });

  it('finds the ambient files again when a file is added, and keeps the requested files', () => {
    const fileNames = ['/repo/a.ts', '/repo/global.d.ts', '/repo/Button.tsx'];
    const { tracker } = createTracker(
      (names) => names.filter((name) => /global|theme/.test(name)),
      () => [...fileNames]
    );
    tracker.ensureFiles(['/repo/Button.tsx']);

    fileNames.push('/repo/theme.ts');
    tracker.onFilesChanged([{ filePath: '/repo/theme.ts', type: 'created' }], () => false);

    expect(tracker.getScriptFileNames()).toEqual([
      '/repo/global.d.ts',
      '/repo/theme.ts',
      '/repo/Button.tsx',
    ]);
  });
});
