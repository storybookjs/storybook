import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { experimental_docgenProvider } from './preset.ts';

const optionsWith = (
  features: Record<string, unknown>,
  frameworkOptions: Record<string, unknown> = {},
  typescript: Record<string, unknown> = {},
  configType?: Options['configType']
) =>
  ({
    configDir: '/workspace/.storybook',
    configType,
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

  it('asks the worker for binding names in the dev server, and not in a build', async () => {
    const dev = await experimental_docgenProvider([], optionsWith({}, {}, {}, 'DEVELOPMENT'));
    const build = await experimental_docgenProvider([], optionsWith({}, {}, {}, 'PRODUCTION'));

    expect(dev[0].options).toEqual({ propsTable: 'api', bindingNames: true });
    expect(build[0].options).toEqual({ propsTable: 'api' });
    expect(build[0].options).not.toHaveProperty('bindingNames');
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
});
