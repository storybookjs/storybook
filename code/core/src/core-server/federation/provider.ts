import assert from 'node:assert/strict';
import type { StorybookConfigRaw } from 'storybook/internal/types';
import { satisfies } from 'verkit';

export class ProviderBuilderError extends Error {}

export type ProviderOptions = Pick<StorybookConfigRaw, 'features' | 'federation'> & {
  specifier?: string;
  additionalSpecifiers?: string[];
  root: string;
};
export type WatchProvider = (
  options: ProviderOptions,
  onReady: (provider: Provider) => void,
  onError: (error: unknown) => void
) => Promise<() => Promise<void>>;
export type Provider = {
  name: string;
  version: string;
  entry?: string;
  exports?: string[];
  additionalEntries?: Map<string, { fileName: string; exports: string[]; entry?: string }>;
  files: Map<string, string | Uint8Array>;
  requirements: Record<string, string>;
};

export type Consumer = {
  version: number;
  dependencies: Record<string, { version: string; range?: string; imports?: string[] }>;
  shared: Record<string, string>;
};

/** Throw for unsafe substitutions and return a warning for a package version mismatch. */
export function validateFederationProvider(provider: Provider, consumer: Consumer) {
  const { name, version, requirements } = provider;
  assert(consumer.version === 1, 'Unsupported federation manifest');
  assert(
    Object.hasOwn(consumer.dependencies, name),
    `Consumer did not opt into replacing "${name}"`
  );
  for (const [id, range] of Object.entries(requirements)) {
    const installed = consumer.shared[id];
    assert(
      Object.hasOwn(consumer.shared, id) && satisfies(installed, range),
      `${name} requires ${id}@${range}, consumer exposes ${installed ?? 'no mapping'}`
    );
  }
  const { range, imports } = consumer.dependencies[name];
  const warnings = [federationVersionWarning(name, version, range)];
  if (imports === undefined) {
    warnings.push(`Cannot verify exports for ${name}. Rebuild the consumer to record its imports.`);
  } else if (!provider.exports) {
    warnings.push(`Cannot verify exports for ${name}. The provider builder did not report them.`);
  } else {
    assert(
      Array.isArray(imports) && imports.every((binding) => typeof binding === 'string'),
      `Invalid import list for ${name}`
    );
    const available = new Set(provider.exports);
    const missing = imports.filter((binding) => binding !== '*' && !available.has(binding));
    assert(
      !missing.length,
      `Replacement for ${name} is missing required exports: ${missing.join(', ')}.`
    );
    if (imports.includes('*')) {
      warnings.push(`Cannot verify namespace or dynamic imports from ${name}.`);
    }
  }
  return warnings.filter(Boolean).join(' ') || undefined;
}

export function federationVersionWarning(name: string, version: string, range?: string) {
  return range && !satisfies(version, range)
    ? `Consumer requests ${name}@${range}, previewing ${version}`
    : undefined;
}
