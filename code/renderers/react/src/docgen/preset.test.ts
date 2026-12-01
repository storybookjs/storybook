import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { experimental_docgenProvider } from './preset.ts';

const optionsFor = (extra: Partial<Options> = {}) =>
  ({
    ...extra,
    configDir: '/project/.storybook',
    presets: { apply: async () => ({}) },
  }) as unknown as Options;

describe('experimental_docgenProvider', () => {
  it('builds the program of the requested components when docgen runs on the main thread', async () => {
    const [descriptor] = await experimental_docgenProvider(
      [],
      optionsFor({ docgenOnMainThread: true })
    );

    expect(descriptor.options).toMatchObject({ onDemandProgram: true });
  });

  it('keeps the whole-project program in the worker', async () => {
    const [descriptor] = await experimental_docgenProvider([], optionsFor());

    expect(descriptor.options).toMatchObject({ onDemandProgram: undefined });
  });
});
