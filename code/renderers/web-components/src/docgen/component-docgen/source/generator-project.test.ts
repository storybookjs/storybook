import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import typescript from 'typescript';
import { join } from 'pathe';
import { dirSync, type DirResult } from 'tmp';

import type { ManifestPackage } from '../manifest/types.ts';
import { GeneratorProject } from './generator-project.ts';

let temp: DirResult;

beforeEach(() => {
  temp = dirSync({ unsafeCleanup: true });
});

afterEach(() => {
  temp.removeCallback();
});

const file = (name: string, contents: string): string => {
  const path = join(temp.name, name);
  writeFileSync(path, contents);
  return path;
};

const projectGeneratingWith = (generate: () => ManifestPackage) =>
  new GeneratorProject(
    typescript,
    { generate },
    { options: { allowJs: true }, fileNames: [], errors: [] },
    undefined
  );

describe('GeneratorProject', () => {
  it('generates the manifest of a set of roots once while the files they import stay the same', () => {
    const root = file('root.js', "import './imported.js';");
    file('imported.js', '');
    const generate = vi.fn((): ManifestPackage => ({ schemaVersion: '1.0.0', modules: [] }));
    const project = projectGeneratingWith(generate);

    const first = project.createManifestForRoots([root]);

    expect(project.createManifestForRoots([root])).toBe(first);
    expect(project.analyzedManifestForRoots([root])).toBe(first);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('generates again once a change to a file the roots import is reported', () => {
    const root = file('root.js', "import './imported.js';");
    const imported = file('imported.js', '');
    const generate = vi.fn((): ManifestPackage => ({ schemaVersion: '1.0.0', modules: [] }));
    const project = projectGeneratingWith(generate);
    project.createManifestForRoots([root]);

    project.onFilesChanged([{ filePath: imported, type: 'changed' }]);

    expect(project.analyzedManifestForRoots([root])).toBeUndefined();
    project.createManifestForRoots([root]);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('has no analyzed manifest for roots it did not generate for', () => {
    const root = file('root.js', '');
    const generate = vi.fn((): ManifestPackage => ({ schemaVersion: '1.0.0', modules: [] }));

    expect(projectGeneratingWith(generate).analyzedManifestForRoots([root])).toBeUndefined();
    expect(generate).not.toHaveBeenCalled();
  });
});
