import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { realpath } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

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

export async function discoverProjects(
  root: string,
  projects: Projects,
  inspect = indexLocalProject
) {
  const registry = new Map<string, Project>();
  const byRoot = new Map<string, Project>();
  const cache = new Map<string, LocalIndex>();
  const workspace = await realpath(root);
  async function visit(base: string, members: Projects, ancestors: string[], path: string[]) {
    const explicitIds = new Set<string>();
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
        const next = [...path, id];
        const existing = byRoot.get(canonical);
        if (existing) {
          assert(
            existing.id === id,
            `Conflicting project IDs "${existing.id}" and "${id}" for ${canonical}`
          );
          existing.paths.push(next);
        } else {
          assert(!registry.has(id), `Duplicate project ID "${id}"`);
        }
        let local: LocalIndex | undefined;
        if (!isStatic) {
          local = cache.get(canonical) ?? (await inspect(canonical));
          cache.set(canonical, local);
        }
        if (!existing && (isStatic || local?.index)) {
          const project = {
            id,
            title,
            paths: [next],
            ...(local?.index
              ? { root: canonical, index: local.index, specifiers: local.specifiers }
              : { staticDir: canonical }),
          };
          registry.set(id, project);
          byRoot.set(canonical, project);
        }
        if (local?.projects.length)
          await visit(canonical, local.projects, [...ancestors, canonical], next);
      }
    }
  }
  await visit(workspace, projects, [workspace], []);
  return [...registry.values()];
}
