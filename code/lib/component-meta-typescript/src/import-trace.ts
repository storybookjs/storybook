import { statSync } from 'node:fs';

import {
  getActiveDocgenTrace,
  getTsconfigExtendsChain,
  isInNodeModules,
  slash,
} from 'storybook/internal/common';

import type ts from 'typescript';

import type { DocgenTypeChecker, DocgenTypeScript } from './docgen-typescript.ts';
import type {
  FileImportEdges,
  ImportClosureWalk,
  RefreshHost,
  RefreshedProgram,
} from './import-closure.ts';
import {
  getFileImportEdges,
  getLocalAmbientDeclarationFiles,
  isBundlerResourceQuery,
  isNonCodeAssetSpecifier,
} from './import-closure.ts';

const COMPONENT_WILDCARD_EXTENSION = /\.(?:vue|svelte)$/i;
const TYPESCRIPT_SOURCE_FILE = /\.([cm]?ts|tsx)$/i;

interface DiskStatInfo {
  mtimeMs: number | undefined;
  size?: number;
  mtimeDateMs?: number;
}

const statDisk = (fileName: string): DiskStatInfo => {
  const stats = statSync(fileName, { throwIfNoEntry: false });
  return stats
    ? { mtimeMs: stats.mtimeMs, size: stats.size, mtimeDateMs: stats.mtime.valueOf() }
    : { mtimeMs: undefined };
};

const mtimeMatches = (tracked: number, info: DiskStatInfo): boolean =>
  tracked === info.mtimeMs || tracked === info.mtimeDateMs;

interface UnresolvedImportAnalysis {
  missing: boolean;
  /** Local files resolved into the program without a module symbol (e.g. non-module scripts). */
  inProgramTargets: string[];
}

const batchDiskStatsCache = new WeakMap<object, Map<string, DiskStatInfo>>();
// Tracks projects where at least one file in the current batch was uncacheable (missing import or
// mid-extraction mtime change). When absent, any node already recorded in `projectTrace.files`
// during this batch has a completely recorded, clean subgraph and needs no re-walk.
const batchUncacheableProjects = new WeakMap<object, WeakSet<object>>();
const fileUnresolvedCache = new WeakMap<RefreshedProgram, Map<string, UnresolvedImportAnalysis>>();

const analyzeUnresolvedImports = (
  program: RefreshedProgram,
  checker: DocgenTypeChecker,
  host: RefreshHost,
  file: ts.SourceFile,
  edges: FileImportEdges
): UnresolvedImportAnalysis => {
  let cache = fileUnresolvedCache.get(program);
  if (!cache) {
    cache = new Map();
    fileUnresolvedCache.set(program, cache);
  }
  const cached = cache.get(file.fileName);
  if (cached !== undefined) {
    return cached;
  }
  const inProgram =
    host.inProgram?.bind(host) ?? ((fileName: string) => !!program.getSourceFile(fileName));
  let missing = false;
  const inProgramTargets: string[] = [];
  for (const specifier of edges.unresolved) {
    const text = specifier.text;
    if (isBundlerResourceQuery(text)) {
      continue;
    }
    if (!COMPONENT_WILDCARD_EXTENSION.test(text) && checker.getSymbolAtLocation(specifier)) {
      continue;
    }
    const resolved = host.resolve(specifier, file);
    if (resolved) {
      if (isInNodeModules(resolved)) {
        continue;
      }
      if (inProgram(resolved)) {
        inProgramTargets.push(resolved);
        continue;
      }
      if (host.refused.has(resolved)) {
        continue;
      }
    } else if (isNonCodeAssetSpecifier(text)) {
      continue;
    }
    missing = true;
  }
  const analysis: UnresolvedImportAnalysis = { missing, inProgramTargets };
  cache.set(file.fileName, analysis);
  return analysis;
};

/**
 * Records this input's project-scoped dependency graph into the active worker batch trace so the
 * main-thread docgen store can check freshness without a live TypeScript program.
 *
 * Consumes the edges already computed by {@link walkImportClosure} during `refreshImports`, so
 * shared barrels are never walked a second time.
 */
export const recordImportTrace = (
  typescript: DocgenTypeScript,
  host: RefreshHost,
  program: RefreshedProgram,
  entryFileNames: readonly string[],
  project: object,
  walk: ImportClosureWalk
): void => {
  const trace = getActiveDocgenTrace();
  if (!trace) {
    return;
  }
  let diskStats = batchDiskStatsCache.get(trace.batch);
  if (!diskStats) {
    diskStats = new Map();
    batchDiskStatsCache.set(trace.batch, diskStats);
  }
  const getStat = (diskPath: string): DiskStatInfo => {
    let info = diskStats.get(diskPath);
    if (!info) {
      info = statDisk(diskPath);
      diskStats.set(diskPath, info);
    }
    return info;
  };
  const toDisk = (fileName: string) =>
    slash(host.toDiskPath ? host.toDiskPath(fileName) : fileName);
  const resolveProgramFile = (fileName: string): ts.SourceFile | undefined =>
    program.getSourceFile(fileName) ?? program.getSourceFile(slash(fileName));

  let projectTrace = trace.batch.projects.get(project);
  if (!projectTrace) {
    const projectInfo = host.projectInfo;
    const tsconfig = projectInfo?.configFileName ? slash(projectInfo.configFileName) : undefined;
    const getOwnedFileNames = projectInfo
      ? () => (projectInfo.getOwnedFileNames?.() ?? projectInfo.getFileNames()).map(slash)
      : undefined;
    projectTrace = {
      ...(tsconfig ? { tsconfig } : {}),
      ...(getOwnedFileNames ? { getOwnedFileNames } : {}),
      sharedRoots: new Set(),
      files: new Map(),
    };
    trace.batch.projects.set(project, projectTrace);
  }
  const sharedRoots = (projectTrace.sharedRoots ??= new Set<string>());

  let inputRoots = trace.input.rootsByProject.get(project);
  if (!inputRoots) {
    inputRoots = new Set<string>();
    trace.input.rootsByProject.set(project, inputRoots);
  }

  const recordLeafRoot = (
    diskPath: string,
    targetRoots: Set<string>,
    programFileName?: string
  ): void => {
    if (isInNodeModules(diskPath)) {
      return;
    }
    targetRoots.add(diskPath);
    const info = getStat(diskPath);
    if (programFileName && host.getTrackedMtime) {
      const tracked = host.getTrackedMtime(programFileName);
      if (tracked !== undefined && !mtimeMatches(tracked, info)) {
        trace.input.uncacheable = true;
      }
    }
    if (!projectTrace.files.has(diskPath)) {
      projectTrace.files.set(diskPath, {
        mtimeMs: info.mtimeMs,
        ...(info.size !== undefined ? { size: info.size } : {}),
        imports: [],
      });
    }
  };

  if (projectTrace.tsconfig) {
    const tsconfig = projectTrace.tsconfig;
    trace.input.tsconfigs.add(tsconfig);
    let chain = trace.batch.tsconfigChains.get(tsconfig);
    if (!chain) {
      chain = getTsconfigExtendsChain(tsconfig).map(slash);
      if (!chain.includes(tsconfig)) {
        chain.push(tsconfig);
      }
      trace.batch.tsconfigChains.set(tsconfig, chain);
    }
    for (const configFile of chain) {
      recordLeafRoot(configFile, sharedRoots);
    }
  }

  // Record local ambient declaration files (`.d.ts` outside `node_modules`) once on the project's
  // shared snapshot roots instead of duplicating them onto every component's entry roots.
  const ambientFiles = getLocalAmbientDeclarationFiles(host.projectInfo?.getFileNames());
  const allEntryFiles = [...entryFileNames, ...ambientFiles];

  let uncacheableProjects = batchUncacheableProjects.get(trace.batch);
  if (!uncacheableProjects) {
    uncacheableProjects = new WeakSet();
    batchUncacheableProjects.set(trace.batch, uncacheableProjects);
  }

  const extraQueue: ts.SourceFile[] = [];
  const seenExtra = new Set<string>();
  const enqueueExtra = (file: ts.SourceFile): void => {
    const diskPath = toDisk(file.fileName);
    if (!isInNodeModules(diskPath) && !seenExtra.has(diskPath)) {
      extraQueue.push(file);
    }
  };

  const checker = program.getTypeChecker();
  const recordFileNode = (file: ts.SourceFile, edges: FileImportEdges): void => {
    const diskPath = toDisk(file.fileName);
    if (isInNodeModules(diskPath)) {
      return;
    }
    const unresolved = analyzeUnresolvedImports(program, checker, host, file, edges);
    if (unresolved.missing) {
      trace.input.uncacheable = true;
      uncacheableProjects.add(project);
    }
    const info = getStat(diskPath);
    if (host.getTrackedMtime) {
      const tracked = host.getTrackedMtime(file.fileName);
      if (tracked !== undefined && !mtimeMatches(tracked, info)) {
        trace.input.uncacheable = true;
        uncacheableProjects.add(project);
      }
    }
    const imports = projectTrace.files.has(diskPath) ? undefined : new Set<string>();
    if (imports) {
      for (const target of edges.targets) {
        const targetDisk = toDisk(target.fileName);
        if (!isInNodeModules(targetDisk)) {
          imports.add(targetDisk);
        }
      }
    }
    for (const scriptTarget of unresolved.inProgramTargets) {
      const targetDisk = toDisk(scriptTarget);
      if (isInNodeModules(targetDisk)) {
        continue;
      }
      imports?.add(targetDisk);
      const targetFile = program.getSourceFile(scriptTarget);
      if (targetFile) {
        enqueueExtra(targetFile);
      } else if (!projectTrace.files.has(targetDisk)) {
        const targetInfo = getStat(targetDisk);
        if (host.getTrackedMtime) {
          const tracked = host.getTrackedMtime(scriptTarget);
          if (tracked !== undefined && !mtimeMatches(tracked, targetInfo)) {
            trace.input.uncacheable = true;
            uncacheableProjects.add(project);
          }
        }
        projectTrace.files.set(targetDisk, {
          mtimeMs: targetInfo.mtimeMs,
          ...(targetInfo.size !== undefined ? { size: targetInfo.size } : {}),
          imports: [],
        });
      }
    }
    if (imports) {
      projectTrace.files.set(diskPath, {
        mtimeMs: info.mtimeMs,
        ...(info.size !== undefined ? { size: info.size } : {}),
        imports: [...imports],
      });
    }
  };

  // Fast path: consume the files and edges already walked by `walkImportClosure` in `refreshImports`.
  for (const [fileName, edges] of walk.edges) {
    const file = program.getSourceFile(fileName);
    if (file) {
      recordFileNode(file, edges);
    }
  }

  // Record any unvisited entry or ambient `.d.ts` roots (and, when a previously walked file in
  // this project was uncacheable, re-walk entry and ambient roots so subsequent inputs in the
  // batch inherit `uncacheable` when they reach an uncacheable file or ambient `.d.ts` root).
  for (const entryFile of allEntryFiles) {
    const file = resolveProgramFile(entryFile);
    if (file && !walk.edges.has(file.fileName) && !projectTrace.files.has(toDisk(file.fileName))) {
      enqueueExtra(file);
    }
  }
  if (uncacheableProjects.has(project) && !trace.input.uncacheable) {
    for (const entryFile of allEntryFiles) {
      const file = resolveProgramFile(entryFile);
      if (file) {
        enqueueExtra(file);
      }
    }
  }

  while (extraQueue.length > 0) {
    const file = extraQueue.pop()!;
    const diskPath = toDisk(file.fileName);
    if (seenExtra.has(diskPath) || isInNodeModules(diskPath)) {
      continue;
    }
    seenExtra.add(diskPath);

    const alreadyRecorded = projectTrace.files.has(diskPath);
    if (alreadyRecorded && (!uncacheableProjects.has(project) || trace.input.uncacheable)) {
      continue;
    }
    const edges =
      walk.edges.get(file.fileName) ?? getFileImportEdges(typescript, program, checker, file);
    recordFileNode(file, edges);
    for (const target of edges.targets) {
      enqueueExtra(target);
    }
  }

  // Any TS source/declaration entry that was never recorded into `projectTrace.files` could not be
  // resolved by `program.getSourceFile()` (so its imports were not walked) — refuse to cache it
  // instead of silently storing an empty import list. Non-TS files (e.g. `.storybook/preview.js`
  // when `allowJs` is off) are ignored by TypeScript and safe to record as leaf stamps.
  const finalizeRoot = (entryFile: string, targetRoots: Set<string>): void => {
    const sf = resolveProgramFile(entryFile);
    const programFileName = sf?.fileName ?? entryFile;
    const diskPath = toDisk(programFileName);
    if (isInNodeModules(diskPath)) {
      return;
    }
    if (!projectTrace.files.has(diskPath)) {
      if (TYPESCRIPT_SOURCE_FILE.test(programFileName)) {
        trace.input.uncacheable = true;
        uncacheableProjects.add(project);
        return;
      }
      recordLeafRoot(diskPath, targetRoots, programFileName);
      return;
    }
    targetRoots.add(diskPath);
    if (host.getTrackedMtime) {
      const tracked = host.getTrackedMtime(programFileName);
      if (tracked !== undefined && !mtimeMatches(tracked, getStat(diskPath))) {
        trace.input.uncacheable = true;
        uncacheableProjects.add(project);
      }
    }
  };

  for (const entryFile of entryFileNames) {
    finalizeRoot(entryFile, inputRoots);
  }
  for (const ambientFile of ambientFiles) {
    finalizeRoot(ambientFile, sharedRoots);
  }
};
