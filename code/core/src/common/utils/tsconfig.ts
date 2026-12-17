import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path';

import * as find from 'empathic/find';
import picomatch from 'picomatch';
import stripJsonComments from 'strip-json-comments';

import { createModuleResolver } from './module-resolver.ts';
import { getProjectRoot } from './paths.ts';

const TSCONFIG_CANDIDATES = ['tsconfig.json', 'tsconfig.base.json', 'tsconfig.app.json'] as const;
const DEFAULT_EXCLUDE_PATTERNS = ['node_modules', 'bower_components', 'jspm_packages'];

type TsconfigReference = { path?: unknown };
type TsconfigConfig = {
  compilerOptions?: {
    baseUrl?: unknown;
    customConditions?: unknown;
    paths?: unknown;
  };
  exclude?: unknown;
  extends?: unknown;
  files?: unknown;
  include?: unknown;
  references?: unknown;
};

type PathsBaseResolution = {
  absoluteBaseUrl?: string;
  pathsBasePath?: string;
};

type TsconfigEntry = {
  config: TsconfigConfig;
  path: string;
};

/** Ownership globs/paths, always expressed relative to a leaf tsconfig directory. */
type OwnershipSpec = {
  exclude?: string[];
  files?: string[];
  include?: string[];
};

export const findTsconfigPath = (cwd: string): string | undefined => {
  const projectRoot = getProjectRoot();

  for (const candidate of TSCONFIG_CANDIDATES) {
    const found = find.up(candidate, { cwd, last: projectRoot });
    if (found) {
      return found;
    }
  }

  return undefined;
};

/**
 * Pick the tsconfig that actually applies to a given file, following project references when the
 * nearest root config is just a references shell (for example Vite's `files: []` root tsconfig).
 *
 * Prefer the config that really owns the file instead of stopping at the first config filename we
 * discover. Ownership also resolves `extends` so inherited `include` / `exclude` / `files` participate
 * (patterns from a base config stay relative to that base, matching `tsc`).
 */
export const findTsconfigPathForFile = (
  cwd: string,
  filePath: string,
  rootTsconfigPath: string | undefined = findTsconfigPath(cwd)
): string | undefined => {
  if (!rootTsconfigPath) {
    return undefined;
  }

  const absoluteFilePath = resolve(filePath);
  const matchingConfigs = collectTsconfigEntries(rootTsconfigPath, new Set()).filter((entry) =>
    tsconfigIncludesFile(entry, absoluteFilePath)
  );

  matchingConfigs.sort((left, right) => compareTsconfigEntries(absoluteFilePath, left, right));

  return matchingConfigs[0]?.path ?? rootTsconfigPath;
};

/**
 * Resolve a tsconfig for either a source file or a directory.
 * Prefer file paths when available; directories must not be passed through
 * `findTsconfigPathForFile` (that would `dirname` them and search from the parent).
 */
export const findTsconfigPathForPath = (path: string): string | undefined => {
  if (isDirectoryPath(path)) {
    return findTsconfigPath(path);
  }

  return findTsconfigPathForFile(dirname(path), path);
};

// Without baseUrl, TypeScript resolves `paths` from the tsconfig that defined them, not the leaf that extends it.
export const getTsconfigPathsBaseDir = (configPath: string): string => {
  const normalizedConfigPath = resolve(configPath);
  const resolved = resolvePathsBase(normalizedConfigPath, new Set());
  return resolved.absoluteBaseUrl ?? resolved.pathsBasePath ?? dirname(normalizedConfigPath);
};

/**
 * The `customConditions` a tsconfig resolves package exports with, following `extends` as `tsc`
 * does: the nearest config that sets them wins.
 */
export const getTsconfigCustomConditions = (configPath: string): string[] => {
  // `extending` holds the configs on the way to this one, which stops a cycle. A config that two
  // branches extend is read for each of them, so the last branch that sets conditions wins.
  const read = (path: string, extending: ReadonlySet<string>): string[] | undefined => {
    const normalizedPath = resolve(path);
    if (extending.has(normalizedPath)) {
      return undefined;
    }
    const config = readTsconfigConfig(normalizedPath);
    const own = config?.compilerOptions?.customConditions;
    if (Array.isArray(own)) {
      return own.filter((value): value is string => typeof value === 'string');
    }
    let inherited: string[] | undefined;
    const extendsPaths = config
      ? getExtendsPaths(normalizedPath, config, { inPackages: true })
      : [];
    const within = new Set(extending).add(normalizedPath);
    for (const extendsPath of extendsPaths) {
      inherited = read(extendsPath, within) ?? inherited;
    }
    return inherited;
  };
  return read(configPath, new Set()) ?? [];
};

/**
 * Returns `configPath` and every config file it extends (including package-resolved configs), in
 * traversal order, without cycles. Used to include extended tsconfigs in freshness tracking.
 */
export const getTsconfigExtendsChain = (configPath: string): string[] => {
  const chain: string[] = [];
  const seen = new Set<string>();
  const visit = (currentPath: string) => {
    const normalized = resolve(currentPath);
    if (seen.has(normalized)) {
      return;
    }
    seen.add(normalized);
    const config = readTsconfigConfig(normalized);
    if (!config) {
      return;
    }
    chain.push(normalized);
    for (const extendedPath of getExtendsPaths(normalized, config, { inPackages: true })) {
      if (extendedPath) {
        visit(extendedPath);
      }
    }
  };
  visit(configPath);
  return chain;
};

function resolvePathsBase(configPath: string, seen: Set<string>): PathsBaseResolution {
  const normalizedConfigPath = resolve(configPath);
  if (seen.has(normalizedConfigPath)) {
    return {};
  }
  seen.add(normalizedConfigPath);

  const config = readTsconfigConfig(normalizedConfigPath);
  if (!config) {
    return {};
  }

  let inherited: PathsBaseResolution = {};
  for (const extendsPath of getExtendsPaths(normalizedConfigPath, config)) {
    const base = resolvePathsBase(extendsPath, seen);
    inherited = {
      absoluteBaseUrl: base.absoluteBaseUrl ?? inherited.absoluteBaseUrl,
      pathsBasePath: base.pathsBasePath ?? inherited.pathsBasePath,
    };
  }

  const ownBaseUrl = config.compilerOptions?.baseUrl;
  const ownPaths = config.compilerOptions?.paths;

  return {
    absoluteBaseUrl:
      typeof ownBaseUrl === 'string' && ownBaseUrl.length > 0
        ? resolve(dirname(normalizedConfigPath), ownBaseUrl)
        : inherited.absoluteBaseUrl,
    pathsBasePath:
      ownPaths !== undefined && ownPaths !== null && typeof ownPaths === 'object'
        ? dirname(normalizedConfigPath)
        : inherited.pathsBasePath,
  };
}

function isDirectoryPath(path: string) {
  try {
    if (existsSync(path)) {
      return statSync(path).isDirectory();
    }
  } catch {
    // Fall through to the extension heuristic below.
  }

  // Non-existent paths: treat extensionless values (e.g. cwd-like basedirs) as directories.
  return extname(path) === '';
}

function collectTsconfigEntries(configPath: string, seen: Set<string>): TsconfigEntry[] {
  const normalizedConfigPath = resolve(configPath);
  if (seen.has(normalizedConfigPath)) {
    return [];
  }
  seen.add(normalizedConfigPath);

  const config = readTsconfigConfig(normalizedConfigPath);
  if (!config) {
    return [];
  }

  return [
    { path: normalizedConfigPath, config },
    ...getReferencedTsconfigPaths(normalizedConfigPath, config).flatMap((referencePath) =>
      collectTsconfigEntries(referencePath, seen)
    ),
  ];
}

function getReferencedTsconfigPaths(configPath: string, config: TsconfigConfig) {
  const references = Array.isArray(config.references)
    ? (config.references as TsconfigReference[])
    : [];

  return references
    .map((reference) => reference.path)
    .filter((referencePath): referencePath is string => typeof referencePath === 'string')
    .map((referencePath) => resolve(dirname(configPath), referencePath))
    .flatMap((referencePath) => resolveReferenceConfigPaths(referencePath));
}

function resolveReferenceConfigPaths(referencePath: string) {
  if (referencePath.endsWith('.json')) {
    return [referencePath];
  }

  return TSCONFIG_CANDIDATES.map((candidate) => resolve(referencePath, candidate));
}

function tsconfigIncludesFile(entry: TsconfigEntry, filePath: string) {
  const configDir = dirname(entry.path);
  const relativeFilePath = normalizePath(relative(configDir, filePath));
  if (relativeFilePath.startsWith('../') || relativeFilePath === '..') {
    return false;
  }

  // Solution-style roots own nothing themselves; callers should match referenced projects instead.
  if (isReferencesShell(entry.config)) {
    return false;
  }

  const ownership = resolveOwnershipSpec(entry.path, entry.config, new Set());

  if (ownership.files && ownership.files.length > 0) {
    const normalizedFilePath = normalizePath(filePath);
    return ownership.files.some(
      (candidatePath) => normalizePath(resolve(configDir, candidatePath)) === normalizedFilePath
    );
  }

  const includePatterns = getIncludePatterns(ownership, entry.config);
  if (includePatterns.length === 0) {
    return false;
  }

  const excludePatterns = [
    ...DEFAULT_EXCLUDE_PATTERNS,
    ...(ownership.exclude ?? []).map(normalizeTsconfigPattern),
  ];

  if (matchesPatterns(relativeFilePath, excludePatterns)) {
    return false;
  }

  return matchesPatterns(relativeFilePath, includePatterns);
}

/**
 * Merge `extends` into an ownership spec for the leaf config.
 * Extended `include` / `exclude` / `files` are rebased from the base config directory onto the leaf
 * directory so picomatch runs against paths relative to the leaf (same effective result as `tsc`).
 */
function resolveOwnershipSpec(
  configPath: string,
  config: TsconfigConfig,
  seen: Set<string>
): OwnershipSpec {
  const normalizedConfigPath = resolve(configPath);
  if (seen.has(normalizedConfigPath)) {
    return {};
  }
  seen.add(normalizedConfigPath);

  let ownership: OwnershipSpec = {};

  for (const extendsPath of getExtendsPaths(normalizedConfigPath, config)) {
    const baseConfig = readTsconfigConfig(extendsPath);
    if (!baseConfig) {
      continue;
    }

    const baseOwnership = resolveOwnershipSpec(extendsPath, baseConfig, seen);
    ownership = mergeOwnershipSpec(
      ownership,
      rebaseOwnershipSpec(baseOwnership, dirname(extendsPath), dirname(normalizedConfigPath))
    );
  }

  return mergeOwnershipSpec(ownership, ownOwnershipSpec(config));
}

function getExtendsPaths(
  configPath: string,
  config: TsconfigConfig,
  /**
   * Whether to find a config in a package, as in `"extends": "@repo/tsconfig/base.json"`. Only the
   * options that are read as they are written ask for it. A config in a package writes its paths
   * and files with `${configDir}`, which is not filled in here.
   */
  { inPackages = false }: { inPackages?: boolean } = {}
) {
  const rawExtends =
    typeof config.extends === 'string'
      ? [config.extends]
      : Array.isArray(config.extends)
        ? config.extends.filter((value): value is string => typeof value === 'string')
        : [];

  return rawExtends.map((extendsPath) => resolveExtendsPath(configPath, extendsPath, inPackages));
}

// As `tsc` finds a config in a package: by the path in it, by the `tsconfig` field of its
// `package.json`, or as its `tsconfig.json`.
let packageConfigResolver: ReturnType<typeof createModuleResolver> | undefined;

function resolveExtendsPath(configPath: string, extendsPath: string, inPackages: boolean) {
  if (inPackages && !extendsPath.startsWith('.') && !isAbsolute(extendsPath)) {
    packageConfigResolver ??= createModuleResolver({
      extensions: ['.json'],
      mainFields: ['tsconfig'],
    });
    for (const specifier of [extendsPath, `${extendsPath}/tsconfig.json`]) {
      try {
        return packageConfigResolver.resolveSync(dirname(configPath), specifier);
      } catch {
        // The next way to find it, and then the path lookup below.
      }
    }
  }

  const resolved = resolve(dirname(configPath), extendsPath);
  if (existsSync(resolved)) {
    return resolved;
  }

  if (!resolved.endsWith('.json')) {
    const withJson = `${resolved}.json`;
    if (existsSync(withJson)) {
      return withJson;
    }
  }

  return resolved;
}

function ownOwnershipSpec(config: TsconfigConfig): OwnershipSpec {
  const ownership: OwnershipSpec = {};

  if (config.files !== undefined) {
    ownership.files = asStringArray(config.files).map(normalizePath);
  }
  if (config.include !== undefined) {
    ownership.include = asStringArray(config.include).map(normalizePath);
  }
  if (config.exclude !== undefined) {
    ownership.exclude = asStringArray(config.exclude).map(normalizePath);
  }

  return ownership;
}

function mergeOwnershipSpec(base: OwnershipSpec, overlay: OwnershipSpec): OwnershipSpec {
  return {
    files: overlay.files !== undefined ? overlay.files : base.files,
    include: overlay.include !== undefined ? overlay.include : base.include,
    exclude: overlay.exclude !== undefined ? overlay.exclude : base.exclude,
  };
}

function rebaseOwnershipSpec(
  ownership: OwnershipSpec,
  fromDir: string,
  toDir: string
): OwnershipSpec {
  return {
    files: ownership.files?.map((pattern) => rebasePattern(pattern, fromDir, toDir)),
    include: ownership.include?.map((pattern) => rebasePattern(pattern, fromDir, toDir)),
    exclude: ownership.exclude?.map((pattern) => rebasePattern(pattern, fromDir, toDir)),
  };
}

function rebasePattern(pattern: string, fromDir: string, toDir: string) {
  return normalizePath(relative(toDir, resolve(fromDir, pattern)));
}

function isReferencesShell(config: TsconfigConfig) {
  if (!Array.isArray(config.references)) {
    return false;
  }

  const hasOwnFiles = Array.isArray(config.files) && config.files.length > 0;
  const hasOwnInclude = Array.isArray(config.include) && config.include.length > 0;
  return !hasOwnFiles && !hasOwnInclude;
}

function getIncludePatterns(ownership: OwnershipSpec, leafConfig: TsconfigConfig) {
  if (ownership.include && ownership.include.length > 0) {
    return ownership.include.map(normalizeTsconfigPattern);
  }

  if (ownership.files && ownership.files.length > 0) {
    return ownership.files.map(normalizePath);
  }

  // Empty `files` on a references shell is handled earlier; remaining empty-files configs own nothing
  // via include defaults unless include was inherited (already handled above).
  if (Array.isArray(leafConfig.files) && leafConfig.files.length === 0 && !ownership.include) {
    return [];
  }

  return ['**/*'];
}

function compareTsconfigEntries(filePath: string, left: TsconfigEntry, right: TsconfigEntry) {
  const leftDir = dirname(left.path);
  const rightDir = dirname(right.path);
  const leftDepth = normalizePath(relative(leftDir, filePath)).split('/').length;
  const rightDepth = normalizePath(relative(rightDir, filePath)).split('/').length;

  if (leftDepth !== rightDepth) {
    return leftDepth - rightDepth;
  }

  const leftIsPrimaryTsconfig = basename(left.path) === 'tsconfig.json' ? 1 : 0;
  const rightIsPrimaryTsconfig = basename(right.path) === 'tsconfig.json' ? 1 : 0;

  return rightIsPrimaryTsconfig - leftIsPrimaryTsconfig;
}

function readTsconfigConfig(configPath: string): TsconfigConfig | undefined {
  /*
   * Do NOT use `typescript.readConfigFile` (or any static `import 'typescript'`) here.
   *
   * This module is exported from `storybook/internal/common`. A top-level TypeScript import
   * pulls the full `typescript` package into every consumer of that barrel — including unit-test
   * processes that only touch unrelated helpers. That has OOM'd the CI Vitest runs (~4GB heap)
   * and timed out imports that load `common` transitively (e.g. docgen-harness loading react
   * `utils.ts`).
   *
   * Prefer the lightweight JSONC path: strip comments + trailing commas, then `JSON.parse`.
   * Enable `trailingCommas` so Vite-style / editor-formatted tsconfigs still parse; without it
   * a trailing comma makes `JSON.parse` fail and we silently skip that config.
   */
  try {
    const content = readFileSync(configPath, 'utf-8');
    return JSON.parse(stripJsonComments(content, { trailingCommas: true })) as TsconfigConfig;
  } catch {
    return undefined;
  }
}

function matchesPatterns(filePath: string, patterns: string[]) {
  return patterns.some((pattern) => picomatch(pattern, { dot: true })(filePath));
}

function normalizeTsconfigPattern(pattern: string) {
  const normalizedPattern = normalizePath(pattern);
  if (normalizedPattern.endsWith('/')) {
    return `${normalizedPattern}**/*`;
  }

  if (!picomatch.scan(normalizedPattern).isGlob && !/\.[^/]+$/.test(normalizedPattern)) {
    return `${normalizedPattern}/**/*`;
  }

  return normalizedPattern;
}

function normalizePath(value: string) {
  return value.replaceAll('\\', '/');
}

function asStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
