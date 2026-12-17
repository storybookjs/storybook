import { basename, dirname, isAbsolute, join, relative } from 'pathe';

import { slash } from '../shared/utils/paths.ts';
import type { ComponentMetaFileSystem, ProjectCommandLine } from './types.ts';

// Adapted from:
// https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L18
export const ROOT_TSCONFIG_NAMES = ['tsconfig.json', 'jsconfig.json'] as const;

export interface OwnedFileNamesContext {
  readonly sys: ComponentMetaFileSystem['sys'];
  readonly docgenTsconfig: string | undefined;
  readonly rootTsConfigs: ReadonlySet<string>;
  readonly getExistingCommandLine: (tsconfig: string) => ProjectCommandLine | undefined;
  readonly parseCommandLine: (tsconfig: string) => ProjectCommandLine;
}

// Adapted from:
// https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L189-L229
export function getReferenceOrder(
  sys: ComponentMetaFileSystem['sys'],
  rootTsConfig: string,
  getCommandLine: (tsConfig: string) => ProjectCommandLine | undefined
): string[] {
  const rootCommandLine = getCommandLine(rootTsConfig);
  if (!rootCommandLine) {
    return [];
  }
  const getReferencesChains = (
    commandLine: ProjectCommandLine,
    tsConfig: string,
    before: string[]
  ): string[][] => {
    if (commandLine.projectReferences?.length) {
      const newChains: string[][] = [];

      for (const projectReference of commandLine.projectReferences) {
        let tsConfigPath = slash(projectReference.path);

        // fix https://github.com/johnsoncodehk/volar/issues/712
        if (sys.directoryExists(tsConfigPath)) {
          const newTsConfigPath = join(tsConfigPath, 'tsconfig.json');
          const newJsConfigPath = join(tsConfigPath, 'jsconfig.json');
          if (sys.fileExists(newTsConfigPath)) {
            tsConfigPath = newTsConfigPath;
          } else if (sys.fileExists(newJsConfigPath)) {
            tsConfigPath = newJsConfigPath;
          }
        }

        const beforeIndex = before.indexOf(tsConfigPath); // cycle
        if (beforeIndex >= 0) {
          newChains.push(before.slice(0, Math.max(beforeIndex, 1)));
        } else {
          const referenceCommandLine = getCommandLine(tsConfigPath);
          if (referenceCommandLine) {
            for (const chain of getReferencesChains(referenceCommandLine, tsConfigPath, [
              ...before,
              tsConfig,
            ])) {
              newChains.push(chain);
            }
          }
        }
      }

      return newChains;
    }
    return [[...before, tsConfig]];
  };

  // This is to be consistent with tsserver behavior
  const chains = getReferencesChains(rootCommandLine, rootTsConfig, []).reverse();
  return [...new Set(chains.flatMap((chain) => chain.toReversed()))];
}

/**
 * Best-effort static filter of `commandLine.fileNames` to the files the manager assigns to
 * `tsconfig` for dev-mode background sweeps, following `findMatchTSConfig`'s discovery, sorting,
 * and project-reference precedence without instantiating TypeScript programs for nested or sibling
 * tsconfigs (important in monorepos like Chromatic where a broad root tsconfig overlaps package
 * tsconfigs). Any edge-case mismatch is harmless: omitted stories extract lazily on click.
 */
export function computeOwnedFileNames(
  ctx: OwnedFileNamesContext,
  tsconfig: string,
  commandLine: ProjectCommandLine
): string[] {
  const target = slash(tsconfig);
  if (
    ctx.docgenTsconfig &&
    target === ctx.docgenTsconfig &&
    !commandLine.projectReferences?.length
  ) {
    return commandLine.fileNames;
  }

  const parsedCache = new Map<
    string,
    { commandLine: ProjectCommandLine; fileSet: Set<string> } | null
  >();
  parsedCache.set(target, {
    commandLine,
    fileSet: new Set(commandLine.fileNames.map(slash)),
  });

  const getParsed = (cfg: string) => {
    const normalized = slash(cfg);
    if (parsedCache.has(normalized)) {
      return parsedCache.get(normalized)!;
    }
    const existing = ctx.getExistingCommandLine(normalized);
    if (existing) {
      const entry = { commandLine: existing, fileSet: new Set(existing.fileNames.map(slash)) };
      parsedCache.set(normalized, entry);
      return entry;
    }
    try {
      const parsed = ctx.parseCommandLine(normalized);
      const entry = { commandLine: parsed, fileSet: new Set(parsed.fileNames.map(slash)) };
      parsedCache.set(normalized, entry);
      return entry;
    } catch {
      parsedCache.set(normalized, null);
      return null;
    }
  };

  const refOrderCache = new Map<string, string[]>();
  const getRefOrder = (rootCfg: string): string[] => {
    let order = refOrderCache.get(rootCfg);
    if (!order) {
      order = getReferenceOrder(ctx.sys, rootCfg, (cfg) => getParsed(cfg)?.commandLine);
      refOrderCache.set(rootCfg, order);
    }
    return order;
  };

  const rootsAboveDirCache = new Map<string, string[]>();
  const findRootsAboveDir = (dir: string): string[] => {
    const cached = rootsAboveDirCache.get(dir);
    if (cached) {
      return cached;
    }
    const found: string[] = [];
    for (const tsConfigName of ROOT_TSCONFIG_NAMES) {
      const candidate = join(dir, tsConfigName);
      if (ctx.sys.fileExists(candidate)) {
        found.push(candidate);
      }
    }
    const parent = dirname(dir);
    const result = parent === dir ? found : [...found, ...findRootsAboveDir(parent)];
    rootsAboveDirCache.set(dir, result);
    return result;
  };

  // Every file in the same directory has the exact same `sortTSConfigs` order, so cache the
  // tsconfigs that outrank `target` once per directory.
  const higherPriorityByDir = new Map<string, string[]>();
  const getHigherPriorityTsconfigs = (dir: string, sampleFile: string): string[] => {
    let higher = higherPriorityByDir.get(dir);
    if (higher) {
      return higher;
    }
    const roots = ctx.docgenTsconfig
      ? [ctx.docgenTsconfig]
      : [...new Set([...ctx.rootTsConfigs, ...findRootsAboveDir(dir)])].sort((a, b) =>
          sortTSConfigs(sampleFile, a, b)
        );

    const seen = new Set<string>();
    higher = [];
    for (const rootCfg of roots) {
      if (rootCfg === target && !commandLine.projectReferences?.length) {
        break;
      }
      for (const candidate of getRefOrder(rootCfg)) {
        if (seen.has(candidate)) {
          continue;
        }
        seen.add(candidate);
        if (candidate === target) {
          higherPriorityByDir.set(dir, higher);
          return higher;
        }
        higher.push(candidate);
      }
    }
    higherPriorityByDir.set(dir, higher);
    return higher;
  };

  return commandLine.fileNames.filter((rawFile) => {
    const fileName = slash(rawFile);
    const dir = dirname(fileName);
    for (const other of getHigherPriorityTsconfigs(dir, fileName)) {
      if (getParsed(other)?.fileSet.has(fileName)) {
        return false;
      }
    }
    return true;
  });
}

// Adapted from:
// https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L365-L385
export function sortTSConfigs(file: string, a: string, b: string) {
  const inA = isFileInDir(file, dirname(a));
  const inB = isFileInDir(file, dirname(b));

  if (inA !== inB) {
    const aWeight = inA ? 1 : 0;
    const bWeight = inB ? 1 : 0;
    return bWeight - aWeight;
  }

  const aLength = a.split('/').length;
  const bLength = b.split('/').length;

  if (aLength === bLength) {
    const aWeight = basename(a) === 'tsconfig.json' ? 1 : 0;
    const bWeight = basename(b) === 'tsconfig.json' ? 1 : 0;
    return bWeight - aWeight;
  }

  return bLength - aLength;
}

// Adapted from:
// https://github.com/volarjs/volar.js/blob/882cd56d46a13d272f34e451f495d3d62251969a/packages/language-server/lib/project/typescriptProject.ts#L387-L390
export function isFileInDir(fileName: string, dir: string) {
  const rel = relative(dir, fileName);
  return !!rel && !rel.startsWith('..') && !isAbsolute(rel);
}
