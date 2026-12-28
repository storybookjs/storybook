import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Options, StorybookConfigRaw } from 'storybook/internal/types';

import { MagicString } from 'magic-string';
import { normalizePath, type Plugin } from 'vite';

import { resolveProvider } from './provider.ts';

type Workspace = {
  overrides: Record<string, string>;
  provides?: NonNullable<StorybookConfigRaw['federation']>['provides'];
};

export async function localFederationPlugin(
  { presets, previewOnly, features }: Options,
  consumerRoot = process.cwd()
): Promise<Plugin | undefined> {
  let workspace: Workspace;
  if (previewOnly && process.env.SB_INTERNAL_FEDERATION_OVERRIDES) {
    workspace = JSON.parse(process.env.SB_INTERNAL_FEDERATION_OVERRIDES);
  } else if (
    !previewOnly &&
    features?.experimental_federation &&
    (await presets.apply('projects'))?.length
  ) {
    workspace = {
      overrides: (await presets.apply('overrides')) ?? {},
      provides: (await presets.apply('federation'))?.provides,
    };
  } else return;
  if (!Object.keys(workspace.overrides).length) return;
  const pkg = JSON.parse(
    await readFile(resolve(consumerRoot, 'package.json'), 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return '{}';
      throw error;
    })
  );
  const dependencies = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
    ...((await presets.apply('federation'))?.dependencies ?? []),
  ]);
  const entries = new Map<string, string>();
  const styles = new Map<string, string>();
  const dedupe = new Set<string>();
  for (const [name, path] of Object.entries(workspace.overrides)) {
    if (!dependencies.has(name) || name === pkg.name) continue;
    const root = resolve(consumerRoot, path);
    const provider = await resolveProvider(root, { provides: workspace.provides });
    assert(
      provider.name === name,
      `Expected federation provider "${name}" at ${root}, found "${provider.name}"`
    );
    const entry = normalizePath(resolve(root, provider.entry));
    entries.set(name, entry);
    if (provider.styles) styles.set(entry, normalizePath(resolve(root, provider.styles)));
    for (const peer of provider.shared) dedupe.add(peer);
  }
  if (!entries.size) return;
  return {
    name: 'storybook:local-federation',
    apply: 'serve',
    // Inject CSS after framework plugins have compiled single-file components to JS.
    enforce: 'post',
    config() {
      return { optimizeDeps: { exclude: [...entries.keys()] }, resolve: { dedupe: [...dedupe] } };
    },
    resolveId: {
      order: 'pre',
      handler(id) {
        return entries.get(id);
      },
    },
    transform(code, id) {
      const css = styles.get(id);
      if (!css) return;
      const result = new MagicString(code);
      result.prepend('import ' + JSON.stringify(css) + ';\n');
      return { code: result.toString(), map: result.generateMap({ hires: true }).toString() };
    },
  };
}
