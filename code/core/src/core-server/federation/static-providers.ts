import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import {
  ProviderBuilderError,
  validateFederationProvider,
  type ProviderOptions as Options,
  type Provider,
  type Consumer,
  type WatchProvider,
} from './provider.ts';

type Slot = {
  buildId?: string;
  previousBuildId?: string;
  fileName?: string;
  entry?: string;
  provider?: Provider;
  error?: unknown;
  warning?: string;
  blocked?: string;
};

export function createStaticProviders({
  features,
  overrides,
  watchProvider,
  names,
  manifest,
  imports,
  invalid,
  notify,
}: Pick<Options, 'features'> & {
  overrides: Record<string, Omit<Options, 'features'>>;
  watchProvider?: WatchProvider;
  names: string[];
  manifest?: Consumer;
  imports: Record<string, string>;
  invalid?: string;
  notify: () => void;
}) {
  const slots: Slot[] = names.map(() => ({}));
  // Only build entries used together. Different consumers may opt into different subsets.
  const groups = new Map<string, number[]>();
  names.forEach((name, index) => {
    const owner = name
      .split('/')
      .slice(0, name.startsWith('@') ? 2 : 1)
      .join('/');
    const key = JSON.stringify([resolve(overrides[name].root), owner]);
    const group = groups.get(key) ?? [];
    group.push(index);
    groups.set(key, group);
  });
  for (const group of groups.values()) group.sort((a, b) => names[a].localeCompare(names[b]));
  const builds = new Map<string, Provider['files']>();
  let revision = 0;
  function status() {
    const blocked = invalid ?? slots.find((s) => s.blocked)?.blocked;
    const stale = slots.some((s) => s.error && s.provider);
    const pending = !blocked && slots.some((s) => !s.provider);
    return {
      revision,
      stale,
      stalePackages: slots.map((s) => !!(s.error && s.provider)),
      blocked,
      pending,
      warnings: slots.flatMap((s) => (s.warning ? [s.warning] : [])),
    };
  }
  const stops = new Map<number, () => Promise<void>>();
  let startup: Promise<void> | undefined;
  function activate() {
    if (invalid || stops.size === groups.size) return;
    // Share in-flight startup. A later navigation can retry groups that never subscribed.
    return (startup ??= startProviders().finally(() => {
      startup = undefined;
    }));
  }
  async function close() {
    await startup;
    await Promise.all(Array.from(stops.values(), (stop) => stop()));
  }
  function publish(group: number[], provider: Provider) {
    const primary = names[group[0]];
    const { buildId: previousBuildId, previousBuildId: expired } = slots[group[0]];
    if (expired) builds.delete(expired);
    try {
      assert(provider.name === primary, `Expected ${primary}, received ${provider.name}`);
      assert(manifest, 'Missing federation manifest');
      // All entries share one file map. Validate the entire graph before exposing any of it.
      const validated = group.map((i) => {
        const entry =
          i === group[0]
            ? { fileName: 'index.js', exports: provider.exports, entry: provider.entry }
            : provider.additionalEntries?.get(names[i]);
        assert(entry, `Missing provider entry for ${names[i]}`);
        const warning = validateFederationProvider(
          { ...provider, name: names[i], exports: entry.exports },
          manifest
        );
        return { provider, fileName: entry.fileName, entry: entry.entry, warning };
      });
      for (const id of Object.keys(provider.requirements))
        assert(Object.hasOwn(imports, id), `Missing import map entry for ${id}`);
      // An iframe reloading via SSE may still be fetching the previous build's chunks or CSS.
      const buildId = String(revision);
      builds.set(buildId, provider.files);
      group.forEach((i, position) => {
        slots[i] = { ...validated[position], buildId, previousBuildId };
      });
    } catch (error) {
      if (previousBuildId) builds.delete(previousBuildId);
      const blocked = error instanceof Error ? error.message : 'Incompatible provider';
      for (const i of group) slots[i] = { blocked };
    }
    revision++;
    notify();
  }

  async function startProviders() {
    for (const group of groups.values()) {
      if (stops.has(group[0])) continue;
      const [name, ...additionalSpecifiers] = group.map((i) => names[i]);
      const fail = (error: unknown) => {
        const previous = slots[group[0]].blocked;
        for (const i of group) {
          const slot = slots[i];
          slot.error = error;
          if (!slot.provider) {
            slot.blocked =
              error instanceof ProviderBuilderError
                ? error.message
                : `Build failed for ${names[i]}. See the Storybook terminal for details.`;
          }
        }
        // Repeated startup failures must not send other open tabs into a reload loop.
        if (slots[group[0]].blocked !== previous) revision++;
        notify();
      };
      try {
        if (!watchProvider)
          throw new ProviderBuilderError(
            'Static overrides require a Vite-based root framework or a workspace-only root with @storybook/builder-vite and Vite installed.'
          );
        const options = { ...overrides[name], features, specifier: name };
        if (additionalSpecifiers.length) {
          options.additionalSpecifiers = additionalSpecifiers;
          options.federation = {
            ...options.federation,
            provides: Object.fromEntries(
              group.flatMap((i) => {
                const id = names[i];
                const config = overrides[id].federation?.provides?.[id];
                return config ? [[id, config]] : [];
              })
            ),
          };
        }
        stops.set(
          group[0],
          await watchProvider(options, (provider) => publish(group, provider), fail)
        );
      } catch (error) {
        fail(error);
      }
    }
  }

  function mappings(prefix: string) {
    const mapped = { ...imports };
    const styles: string[] = [];
    for (const group of groups.values()) {
      // The same relative chunk must resolve to one browser module URL across all entries.
      const base = prefix + slots[group[0]].buildId + '/';
      for (const i of group) mapped[names[i]] = base + slots[i].fileName;
      if (slots[group[0]].provider?.files.has('overlay.css')) styles.push(base + 'overlay.css');
    }

    return { mapped, styles };
  }
  function packages(originalMode: boolean) {
    return names.map((name, i) => ({
      name,
      installed: manifest?.dependencies?.[name]?.version,
      version: originalMode ? undefined : slots[i].provider?.version,
      entry: originalMode ? undefined : slots[i].entry,
      warning: originalMode ? undefined : slots[i].warning,
      stale: !originalMode && !!(slots[i].error && slots[i].provider),
    }));
  }
  return {
    status,
    activate,
    close,
    mappings,
    packages,
    errors: () => slots.map((s) => s.error),
    file: (buildId: string, path: string) => builds.get(buildId)?.get(path),
  };
}
