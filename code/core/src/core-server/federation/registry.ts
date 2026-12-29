import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { realpath } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, relative, resolve } from 'pathe';

import { getInterpretedFile } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type {
  NormalizedStoriesSpecifier,
  StorybookConfigRaw,
  StoryIndex,
} from 'storybook/internal/types';

import { glob, isDynamicPattern } from 'tinyglobby';

type Projects = NonNullable<StorybookConfigRaw['projects']>;
export type LocalIndex = {
  projects: Projects;
  index?: StoryIndex;
  specifiers?: NormalizedStoriesSpecifier[];
};
export type Project = { id: string; title: string; paths: string[][] } & (
  | { root: string; index: StoryIndex; specifiers?: NormalizedStoriesSpecifier[] }
  | { staticDir: string }
  | { root: string; failure: string }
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
) {
  assert(
    Number.isSafeInteger(concurrency) && concurrency > 0,
    'federation.indexConcurrency must be a positive integer'
  );
  type Job = {
    id?: string;
    root: string;
    signal?: AbortSignal;
    result: PromiseWithResolvers<LocalIndex>;
  };
  const queued: Job[] = [];
  let active = 0;
  async function run(job: Job) {
    try {
      job.signal?.throwIfAborted();
      job.result.resolve(await inspect(job.root, job.signal));
    } catch (error) {
      job.result.reject(error);
    } finally {
      const next = queued.shift();
      if (next) queueMicrotask(() => void run(next));
      else active--;
    }
  }
  function enqueue(root: string, signal?: AbortSignal, id?: string) {
    const job = { root, signal, id, result: Promise.withResolvers<LocalIndex>() };
    if (active < concurrency) {
      active++;
      void run(job);
    } else queued.push(job);
    return job.result.promise;
  }
  // Promote an existing job only. A URL must never be able to schedule a new directory.
  enqueue.prioritize = (id: string) => {
    const position = queued.findIndex((job) => job.id === id);
    if (position < 0) return;
    const [job] = queued.splice(position, 1);
    queued.unshift(job);
    return job.result.promise;
  };
  return enqueue;
}

function validProjectId(id: string) {
  return /^[a-z0-9][a-z0-9_-]*$/.test(id) && id !== 'local';
}

function inferProjectId(path: string) {
  const segments = path.toLowerCase().split('/');
  if (
    segments.every(
      (segment) => validProjectId(segment) && !segment.includes('--') && !segment.endsWith('-')
    )
  ) {
    return segments.join('--');
  }

  // Keep links independent of checkout location and discovery order. Different names can
  // produce the same slug, so include a fingerprint even when there is no collision today.
  const slug = path
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const suffix = createHash('sha256').update(path).digest('hex').slice(0, 12);
  return `${slug || 'project'}-${suffix}`;
}

export async function discoverProjects(
  root: string,
  projects: Projects,
  inspect: (
    root: string,
    signal?: AbortSignal,
    id?: string
  ) => Promise<LocalIndex> = createWorkspaceIndexer(),
  progress?: {
    signal: AbortSignal;
    publish: (project: Project, order: number[]) => Promise<void>;
  }
) {
  const cache = new Map<string, Promise<LocalIndex>>();
  const workspace = await realpath(root);
  const controller = new AbortController();
  const signal = progress
    ? AbortSignal.any([progress.signal, controller.signal])
    : controller.signal;
  const published = new Map<string, string>();
  const projectIds = new Map<string, string>();
  const explicit = new Map<string, { id: string; title: string }>();
  async function reportConflict(message: string, order: number[]) {
    if (!progress) throw new Error(message);
    logger.warn(message);
    // User project IDs must start with a letter or digit.
    const id = '-config-error-' + order.join('-');
    await progress.publish(
      { id, title: 'Project configuration error', paths: [], root: workspace, failure: message },
      order
    );
  }
  async function publish(project: Project, canonical: string, order: number[]) {
    signal.throwIfAborted();
    const existing = published.get(project.id);
    if (existing === canonical) return;
    const previous = projectIds.get(canonical);
    const conflict = existing
      ? `Duplicate project ID "${project.id}" for ${canonical}, already published for ${existing}`
      : previous
        ? `Conflicting project IDs "${previous}" and "${project.id}" for ${canonical}`
        : undefined;
    if (conflict) {
      await reportConflict(conflict, order);
      return;
    }
    projectIds.set(canonical, project.id);
    published.set(project.id, canonical);
    await progress?.publish(project, order);
  }

  async function visit(
    base: string,
    members: Projects,
    ancestors: string[],
    path: string[],
    order: number[]
  ): Promise<Project[]> {
    const explicitIds = new Set<string>();
    const candidates = [];
    const declared = new Set<string>();
    for (const [memberIndex, member] of members.entries()) {
      if (typeof member !== 'string') {
        const id = member.id.toLowerCase();
        const problem = !validProjectId(id)
          ? `Invalid project ID "${id}"`
          : explicitIds.has(id)
            ? `Duplicate project ID "${id}"`
            : undefined;
        if (problem) {
          await reportConflict(problem, [...order, -1, memberIndex]);
          continue;
        }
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
        let failure: string | undefined;
        const canonical = await realpath(dir).catch((error) => {
          if (!progress) throw error;
          failure = String(error);
          return dir;
        });
        if (!isStatic && ancestors.includes(canonical)) {
          if (canonical !== workspace || path.length)
            logger.warn(
              `Skipping cyclic Storybook project: ${[...ancestors, canonical].join(' -> ')}`
            );
          continue;
        }
        const title =
          typeof member === 'string' ? basename(canonical) : (member.title ?? member.id);
        const id =
          typeof member === 'string'
            ? inferProjectId(relative(workspace, canonical))
            : member.id.toLowerCase();
        if (typeof member !== 'string' && !isStatic) {
          declared.add(canonical);
          if (!explicit.has(canonical)) explicit.set(canonical, { id, title });
        }
        candidates.push({
          id,
          title,
          isStatic,
          canonical,
          failure,
          inferred: typeof member === 'string',
        });
      }
    }

    // Limit only worker processes. A parent holding a slot while awaiting its children can deadlock.
    const branches = await Promise.all(
      candidates.map(async (candidate, position): Promise<Project[]> => {
        const { isStatic, canonical, failure } = candidate;
        if (candidate.inferred && declared.has(canonical)) return [];
        const { id, title } = (candidate.inferred && explicit.get(canonical)) || candidate;
        const next = [...path, id];
        const entry = { id, title, paths: [next] };
        const rank = [...order, position];
        if (failure) {
          const project = { ...entry, root: canonical, failure };
          await publish(project, canonical, rank);
          return [project];
        }
        if (isStatic) {
          const project = { ...entry, staticDir: canonical };
          await publish(project, canonical, rank);
          return [project];
        }
        signal.throwIfAborted();
        const pending = cache.get(canonical) ?? inspect(canonical, signal, id);
        cache.set(canonical, pending);
        let local: LocalIndex;
        try {
          local = await pending;
        } catch (error) {
          if (!progress || signal.aborted) throw error;
          const project = { ...entry, root: canonical, failure: String(error) };
          await publish(project, canonical, rank);
          return [project];
        }
        const branch: Project[] = [];
        if (local.index) {
          const project = {
            ...entry,
            root: canonical,
            index: local.index,
            specifiers: local.specifiers,
          };
          await publish(project, canonical, rank);
          branch.push(project);
        }
        if (local.projects.length) {
          branch.push(
            ...(await visit(canonical, local.projects, [...ancestors, canonical], next, rank))
          );
        }
        return branch;
      })
    );
    return branches.flat();
  }
  const registry = new Map<string, Project>();
  try {
    // Commit paths in configuration order, regardless of which worker finished first.
    for (const project of await visit(workspace, projects, [workspace], [], [])) {
      // A conflicting branch may precede the published one in configuration order.
      const canonical = 'root' in project ? project.root : project.staticDir;
      if (published.get(project.id) !== canonical) continue;
      const existing = registry.get(project.id);
      if (existing) existing.paths.push(...project.paths);
      else registry.set(project.id, project);
    }
    return [...registry.values()];
  } catch (error) {
    controller.abort();
    throw error;
  }
}
