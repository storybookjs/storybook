import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { realpath } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, resolve } from 'node:path';

import { getInterpretedFile } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type {
  NormalizedStoriesSpecifier,
  StorybookConfigRaw,
  StoryIndex,
} from 'storybook/internal/types';

import pLimit from 'p-limit';
import { glob, isDynamicPattern } from 'tinyglobby';

type Projects = NonNullable<StorybookConfigRaw['projects']>;
export type LocalIndex = {
  projects: Projects;
  index?: StoryIndex;
  specifiers?: NormalizedStoriesSpecifier[];
};
type Project = { id: string; title: string; paths: string[][] } & (
  | { root: string; index: StoryIndex; specifiers?: NormalizedStoriesSpecifier[] }
  | { staticDir: string }
);

export async function indexLocalProject(root: string, signal?: AbortSignal): Promise<LocalIndex> {
  const worker = fork(
    new URL(import.meta.resolve('storybook/internal/federation-index-worker')),
    [],
    { cwd: root, execArgv: [], timeout: 60000, serialization: 'advanced', signal }
  );
  let reply: (LocalIndex & { failure?: string }) | undefined;
  worker.on('message', (message) => {
    reply = message as typeof reply;
  });
  const [code, exitSignal] = await once(worker, 'exit');
  assert(
    code === 0 && reply?.projects,
    `Failed to index ${root}: ${reply?.failure ?? exitSignal ?? code}`
  );
  return reply;
}

export function createWorkspaceIndexer(
  concurrency = Math.max(1, Math.floor(availableParallelism() / 2)),
  inspect = indexLocalProject
): typeof indexLocalProject {
  assert(
    Number.isSafeInteger(concurrency) && concurrency > 0,
    'federation.indexConcurrency must be a positive integer'
  );
  const limit = pLimit(concurrency);
  return (root, signal) =>
    limit(() => {
      signal?.throwIfAborted();
      return inspect(root, signal);
    });
}

export async function discoverProjects(
  root: string,
  projects: Projects,
  inspect = createWorkspaceIndexer()
) {
  const cache = new Map<string, Promise<LocalIndex>>();
  const workspace = await realpath(root);
  const controller = new AbortController();
  const { signal } = controller;

  async function visit(
    base: string,
    members: Projects,
    ancestors: string[],
    path: string[]
  ): Promise<Project[]> {
    const explicitIds = new Set<string>();
    const candidates = [];
    for (const member of members) {
      if (typeof member !== 'string') {
        const id = member.id.toLowerCase();
        assert(!explicitIds.has(id), `Duplicate project ID "${id}"`);
        explicitIds.add(id);
      }
      const spec =
        typeof member === 'string'
          ? member
          : 'staticDir' in member
            ? member.staticDir
            : member.root;
      const isStatic = typeof member !== 'string' && 'staticDir' in member;
      const pattern = typeof member === 'string' && isDynamicPattern(spec);
      const matches = pattern
        ? (
            await glob(spec, {
              cwd: base,
              onlyDirectories: true,
              ignore: ['**/node_modules/**', '**/.git/**'],
            })
          ).sort()
        : [spec];
      for (const match of matches) {
        const dir = resolve(base, match);
        if (pattern && !getInterpretedFile(resolve(dir, '.storybook/main'))) continue;
        const canonical = await realpath(dir);
        if (!isStatic && ancestors.includes(canonical)) {
          if (canonical !== workspace || path.length)
            logger.warn(
              `Skipping cyclic Storybook project: ${[...ancestors, canonical].join(' -> ')}`
            );
          continue;
        }
        const title =
          typeof member === 'string' ? basename(canonical) : (member.title ?? member.id);
        const id = (typeof member === 'string' ? basename(canonical) : member.id).toLowerCase();
        assert(/^[a-z0-9][a-z0-9_-]*$/.test(id) && id !== 'local', `Invalid project ID "${id}"`);
        candidates.push({ id, title, isStatic, canonical });
      }
    }

    // Limit only worker processes. A parent holding a slot while awaiting its children can deadlock.
    const branches = await Promise.all(
      candidates.map(async ({ id, title, isStatic, canonical }): Promise<Project[]> => {
        const next = [...path, id];
        const entry = { id, title, paths: [next] };
        if (isStatic) return [{ ...entry, staticDir: canonical }];
        signal.throwIfAborted();
        const pending = cache.get(canonical) ?? inspect(canonical, signal);
        cache.set(canonical, pending);
        const local = await pending;
        const children = local.projects.length
          ? await visit(canonical, local.projects, [...ancestors, canonical], next)
          : [];
        if (local.index)
          children.unshift({
            ...entry,
            root: canonical,
            index: local.index,
            specifiers: local.specifiers,
          });
        return children;
      })
    );
    return branches.flat();
  }
  const registry = new Map<string, Project>();
  const byRoot = new Map<string, Project>();
  try {
    // Commit paths in configuration order, regardless of which worker finished first.
    for (const project of await visit(workspace, projects, [workspace], [])) {
      const canonical = 'root' in project ? project.root : project.staticDir;
      const existing = byRoot.get(canonical);
      if (existing) {
        assert(
          existing.id === project.id,
          `Conflicting project IDs "${existing.id}" and "${project.id}" for ${canonical}`
        );
        existing.paths.push(...project.paths);
      } else {
        assert(!registry.has(project.id), `Duplicate project ID "${project.id}"`);
        registry.set(project.id, project);
        byRoot.set(canonical, project);
      }
    }
    return [...registry.values()];
  } catch (error) {
    controller.abort();
    throw error;
  }
}
