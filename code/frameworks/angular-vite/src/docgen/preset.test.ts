import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { experimental_docgenProvider } from './preset.ts';

const optionsWith = (
  features: Record<string, unknown>,
  frameworkOptions: Record<string, unknown> = {},
  typescript: Record<string, unknown> = {}
) =>
  ({
    configDir: '/workspace/.storybook',
    presets: {
      apply: async (key: string) => {
        if (key === 'features') {
          return features;
        }
        if (key === 'framework') {
          return { name: '@storybook/angular-vite', options: frameworkOptions };
        }
        if (key === 'frameworkOptions') {
          return frameworkOptions;
        }
        if (key === 'typescript') {
          return typescript;
        }
        return undefined;
      },
    },
  }) as unknown as Options;

describe('experimental_docgenProvider', () => {
  it('contributes the worker descriptor', async () => {
    const result = await experimental_docgenProvider([], optionsWith({}));

    expect(result).toHaveLength(1);
    expect(result[0].moduleSpecifier).toContain('docgen-worker');
    expect(result[0].options).toEqual({ propsTable: 'api' });
  });

  it('says that its provider answers which components a story file can name', async () => {
    const result = await experimental_docgenProvider([], optionsWith({}));

    expect(result[0].storyComponents).toBe(true);
  });

  it('hands the worker the mode the deprecated feature maps onto', async () => {
    const result = await experimental_docgenProvider(
      [],
      optionsWith({ angularFilterNonInputControls: true })
    );

    expect(result[0].options).toEqual({ propsTable: 'inputs' });
  });

  it('hands the worker the framework option, which outranks the deprecated feature', async () => {
    const result = await experimental_docgenProvider(
      [],
      optionsWith({ angularFilterNonInputControls: true }, { propsTable: 'all' })
    );

    expect(result[0].options).toEqual({ propsTable: 'all' });
  });

  it('hands the worker the docgenSpecifier with the config directory it resolves from', async () => {
    const result = await experimental_docgenProvider(
      [],
      optionsWith({}, {}, { docgenSpecifier: '@typescript/native' })
    );

    expect(result[0].options).toEqual({
      propsTable: 'api',
      typeScriptSpecifier: { specifier: '@typescript/native', configDir: '/workspace/.storybook' },
    });
  });

  it('hands the worker the docgen tsconfig, resolved from the config directory', async () => {
    const result = await experimental_docgenProvider(
      [],
      optionsWith({}, {}, { docgenTsconfig: '../tsconfig.docgen.json' })
    );

    expect(result[0].options).toMatchObject({ tsconfig: '/workspace/tsconfig.docgen.json' });
  });
});
