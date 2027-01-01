import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

import { dirname, join } from 'pathe';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { AGENT_TOOLING, agentTooling } from './common-jobs.ts';
import { selectPathTriggeredJobs } from './focus.ts';

const ROOT = join(import.meta.dirname, '../..');
const PROJECTS = AGENT_TOOLING.map(({ dir }) => `${dir}/`);
const projectOf = (file: string) => PROJECTS.find((project) => file.startsWith(project));

/** The files a project names by a relative path that leaves its own directory. */
const loadedFromOutside = execFileSync(
  'git',
  ['grep', '-oE', String.raw`'(\.\./)+[^']+'`, '--', ...PROJECTS],
  { cwd: ROOT, encoding: 'utf8' }
)
  .split('\n')
  .flatMap((line) => {
    const [, file, specifier] = line.match(/^(.+?):'(.+)'$/) ?? [];
    const target = file && join(dirname(file), specifier);
    return target &&
      !target.startsWith(projectOf(file)!) &&
      statSync(join(ROOT, target), { throwIfNoEntry: false })?.isFile()
      ? [target]
      : [];
  });

const overridesOf = (dir: string): Record<string, string> => {
  const { overrides = {}, catalog } = parse(
    readFileSync(join(ROOT, dir, 'pnpm-workspace.yaml'), 'utf8')
  );
  return Object.fromEntries(
    Object.entries(overrides).map(([name, range]) => [
      name,
      range === 'catalog:' ? catalog[name] : range,
    ])
  );
};

/** The packages a file needs, through the files it imports by a relative path. */
const packagesOf = (file: string, seen = new Set<string>()): string[] => {
  if (seen.has(file)) {
    return [];
  }
  seen.add(file);

  return [...readFileSync(join(ROOT, file), 'utf8').matchAll(/\bfrom '([^']+)'/g)].flatMap(
    ([, specifier]) => {
      if (specifier.startsWith('.')) {
        return packagesOf(join(dirname(file), specifier), seen);
      }
      return specifier.startsWith('node:') ? [] : [specifier];
    }
  );
};

describe('agent tooling projects', () => {
  it('start the agent tooling job for every file they load from outside their directory', () => {
    expect(loadedFromOutside).not.toEqual([]);
    expect(
      loadedFromOutside.filter((file) => !selectPathTriggeredJobs([file]).includes(agentTooling))
    ).toEqual([]);
  });

  it('load no file from another project that needs a package, as only their own is installed', () => {
    expect(loadedFromOutside.filter(projectOf).flatMap((file) => packagesOf(file))).toEqual([]);
  });

  it.each(AGENT_TOOLING)('$dir resolves the packages it shares with the root alike', ({ dir }) => {
    const rootOverrides = overridesOf('.');
    const overrides = overridesOf(dir);
    const shared = Object.keys(overrides).filter((name) => name in rootOverrides);

    expect(Object.fromEntries(shared.map((name) => [name, overrides[name]]))).toEqual(
      Object.fromEntries(shared.map((name) => [name, rootOverrides[name]]))
    );
  });
});
