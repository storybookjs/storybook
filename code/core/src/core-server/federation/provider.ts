import assert from 'node:assert/strict';
import type { StorybookConfigRaw } from 'storybook/internal/types';
import { satisfies } from 'verkit';

export class ProviderBuilderError extends Error {}

export type ProviderOptions = Pick<StorybookConfigRaw, 'features' | 'federation'> & {
  specifier?: string;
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
  files: Map<string, string | Uint8Array>;
  requirements: Record<string, string>;
};

export type Consumer = {
  version: number;
  dependencies: Record<string, { version: string; range?: string }>;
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
  return federationVersionWarning(name, version, consumer.dependencies[name].range);
}

export function federationVersionWarning(name: string, version: string, range?: string) {
  return range && !satisfies(version, range)
    ? `Consumer requests ${name}@${range}, previewing ${version}`
    : undefined;
}
