import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';

import type { Options, StorybookConfigRaw } from 'storybook/internal/types';

import { MagicString } from 'magic-string';
import { normalizePath, type Plugin } from 'vite';

import { packageMetadata } from '../plugins/federation.ts';
import { escapeGlobPath } from '../plugins/storybook-optimize-deps-plugin.ts';
import { resolveProvider } from './provider.ts';
import { federationRange } from './range.ts';
import { federationPackageName } from './specifier.ts';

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
  const { federationToolbarScript, federationVersionWarning } =
    await import('storybook/internal/core-server');
  const packages = [];
  const skipped = [];
  const require = createRequire(resolve(consumerRoot, 'package.json'));
  const entries = new Map<string, string>();
  const styles = new Map<string, string>();
  const providerRoots: string[] = [];
  const dedupe = new Set<string>();
  for (const [name, path] of Object.entries(workspace.overrides)) {
    const owner = federationPackageName(name);
    if ((!dependencies.has(owner) && !dependencies.has(name)) || owner === pkg.name) {
      skipped.push({
        name,
        reason:
          owner === pkg.name
            ? 'This project provides the package.'
            : 'This project does not declare the dependency.',
      });
      continue;
    }
    const root = resolve(consumerRoot, path);
    const provider = await resolveProvider(root, { provides: workspace.provides }, name);
    let installed;
    try {
      installed = packageMetadata(require.resolve(name), owner)?.version;
    } catch {
      // A workspace can supply the only copy of a package.
    }
    const entry = normalizePath(resolve(root, provider.entry));
    const entryPath = normalizePath(relative(root, entry));
    const warnings: string[] = [];
    const declared =
      pkg.dependencies?.[owner] ??
      pkg.devDependencies?.[owner] ??
      pkg.peerDependencies?.[owner] ??
      pkg.optionalDependencies?.[owner];
    if (declared) {
      const range = await federationRange(consumerRoot, owner, declared, installed);
      const warning = range
        ? federationVersionWarning(name, provider.version, range)
        : `Could not verify ${owner}@${declared}.`;
      if (warning) warnings.push(warning);
    }
    for (const peer of provider.shared) {
      const required = await provider.peerRange(peer);
      if (!required) {
        if (!provider.meta[peer]?.optional)
          warnings.push(`Could not verify ${peer}@${provider.peers[peer]}.`);
        continue;
      }
      let version;
      try {
        version = packageMetadata(require.resolve(peer), federationPackageName(peer))?.version;
      } catch {
        // Vite may still resolve an ESM-only peer or a custom alias.
      }
      if (!version) {
        if (!provider.meta[peer]?.optional) warnings.push(`Could not verify ${peer}@${required}.`);
      } else if (federationVersionWarning(peer, version, required)) {
        warnings.push(`${name} requires ${peer}@${required}, consumer has ${version}.`);
      }
    }
    packages.push({
      name,
      installed,
      version: provider.version,
      entry: entryPath.startsWith('../') ? undefined : entryPath,
      warning: warnings.join(' ') || undefined,
    });
    entries.set(name, entry);
    providerRoots.push(normalizePath(root) + '/');
    if (provider.styles) styles.set(entry, normalizePath(resolve(root, provider.styles)));
    for (const peer of provider.shared) dedupe.add(peer);
  }
  const script = federationToolbarScript({ mode: 'local', packages, skipped });
  return {
    name: 'storybook:local-federation',
    apply: 'serve',
    // Inject CSS after framework plugins have compiled single-file components to JS.
    enforce: 'post',
    transformIndexHtml() {
      return [{ tag: 'script', children: script, injectTo: 'body' }];
    },
    config() {
      if (!entries.size) return;
      // Scan the replacement's imports up front. Discovering them after the first story
      // loads can invalidate the consumer's optimized modules mid-request.
      return {
        optimizeDeps: {
          entries: Array.from(entries.values(), (entry) => escapeGlobPath(entry)),
          exclude: [...entries.keys()],
        },
        resolve: { dedupe: [...dedupe] },
      };
    },
    resolveId: {
      order: 'pre',
      handler(id) {
        return entries.get(id);
      },
    },
    handleHotUpdate({ file, modules, server }) {
      if (!file.endsWith('.css') || !providerRoots.some((root) => file.startsWith(root))) return;
      // Angular replaces CSS modules with their importers. Keep Vite's self-accepting
      // stylesheet in the update so the browser also fetches the new CSS.
      const css = server.moduleGraph.getModuleById(file);
      if (css?.isSelfAccepting && !modules.includes(css)) return [...modules, css];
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
