import { dirname } from 'pathe';
import { parse, YAMLParseError } from 'yaml';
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

// The failsafe schema reads every scalar as the text of the file, so `10.0` stays `10.0`, and a key
// without a value as ''.
const orEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? {} : value), schema);
const PnpmCatalog = orEmpty(z.record(z.string(), z.string())).transform((entries) =>
  Object.fromEntries(Object.entries(entries).filter(([, version]) => version !== ''))
);
const PnpmWorkspace = z.object({
  catalog: PnpmCatalog.optional(),
  catalogs: orEmpty(z.record(z.string(), PnpmCatalog)).optional(),
});

// pnpm names the top-level `catalog:` `default`.
export const pnpmCatalogs = (
  yaml: string
): { catalogs: Record<string, Record<string, string>> } | { problem: string } => {
  let data: unknown;
  try {
    data = parse(yaml, { schema: 'failsafe' }) ?? {};
  } catch (error) {
    if (!(error instanceof YAMLParseError)) {
      throw error;
    }
    // The message goes on with an excerpt of the file after a line that ends with a colon.
    return { problem: error.message.split('\n')[0]!.replace(/:$/, '') };
  }
  const parsed = PnpmWorkspace.safeParse(data);
  if (!parsed.success) {
    return {
      problem: parsed.error.issues
        .map(({ path, message }) => `${path.join('.') || 'the top level'}: ${message}`)
        .join('; '),
    };
  }
  const { catalog, catalogs } = parsed.data;
  return { catalogs: { ...catalogs, ...(catalog && { default: catalog }) } };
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
