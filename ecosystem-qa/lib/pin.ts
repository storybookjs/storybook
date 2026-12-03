import { dirname } from 'pathe';
import { parse } from 'yaml';
import { z } from 'zod';

import { FRAMEWORKS, type CatalogEntry, type Feature } from './schema.ts';

const LOCKFILES: Record<string, CatalogEntry['packageManager']> = {
  'package-lock.json': 'npm',
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
  'bun.lockb': 'bun',
};

export const packageManagerOf = (paths: string[]): CatalogEntry['packageManager'] | null => {
  const managers = new Set(paths.flatMap((path) => LOCKFILES[path] ?? []));
  return managers.size === 1 ? [...managers][0]! : null;
};

const MAIN_CONFIG = /(?:^|\/)([^/]*storybook[^/]*)\/main\.[cm]?[jt]sx?$/;

export const storybookDirsOf = (paths: string[]): { dir: string; main: string }[] => {
  const packages = new Set(
    paths.filter((path) => /(?:^|\/)package\.json$/.test(path)).map((path) => dirname(path))
  );
  return paths
    .filter((path) => !path.split('/').includes('node_modules') && MAIN_CONFIG.test(path))
    .map((main) => {
      let dir = dirname(main);
      while (dir !== '.' && !packages.has(dir)) {
        dir = dirname(dir);
      }
      return { dir, main };
    });
};

const FEATURE_PACKAGES: Record<string, Feature> = {
  '@storybook/addon-vitest': 'vitest',
  '@storybook/experimental-addon-test': 'vitest',
  '@storybook/addon-docs': 'docs',
  '@storybook/addon-essentials': 'docs',
  '@storybook/addon-a11y': 'a11y',
  '@storybook/test-runner': 'test-runner',
  'msw-storybook-addon': 'msw',
};

export const PackageJson = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
});
export type PackageJson = z.infer<typeof PackageJson>;

// YAML reads a bare `9` as a number, which is still a version specifier.
const PnpmCatalog = z.record(z.string(), z.coerce.string());
const PnpmWorkspace = z.object({
  catalog: PnpmCatalog.optional(),
  catalogs: z.record(z.string(), PnpmCatalog).optional(),
});

// pnpm names the top-level `catalog:` `default`.
export const pnpmCatalogs = (yaml: string): Record<string, Record<string, string>> => {
  const { catalog, catalogs } = PnpmWorkspace.parse(parse(yaml) ?? {});
  return { ...catalogs, ...(catalog && { default: catalog }) };
};

const resolve = (range: string, name: string, catalogs: Record<string, Record<string, string>>) => {
  const catalog = /^catalog:(.*)$/.exec(range)?.[1];
  return catalog === undefined ? range : (catalogs[catalog || 'default']?.[name] ?? range);
};

export const storybookFacts = (
  own: PackageJson,
  root: PackageJson,
  { catalogs = {}, main }: { catalogs?: Record<string, Record<string, string>>; main?: string } = {}
) => {
  const deps = {
    ...root.dependencies,
    ...root.devDependencies,
    ...own.dependencies,
    ...own.devDependencies,
  };
  const installed = FRAMEWORKS.filter((name) => name in deps);
  const named = installed.filter(
    (name) => main?.includes(`'${name}'`) || main?.includes(`"${name}"`)
  );
  const frameworks = named.length > 0 ? named : installed;
  const source = deps.storybook === undefined ? frameworks[0] : 'storybook';
  const declared = source && deps[source];
  const range = source && declared ? resolve(declared, source, catalogs) : null;
  const major = /^[\^~>=v]*(\d+)\b/.exec(range ?? '')?.[1];
  return {
    storybook: range,
    major: major === undefined ? null : Number(major),
    frameworks,
    features: [...new Set(Object.keys(deps).flatMap((name) => FEATURE_PACKAGES[name] ?? []))],
  };
};
