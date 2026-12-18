import { describe, expectTypeOf, it } from 'vitest';

import { definePreview } from 'storybook/internal/csf';

import a11yAddon, {
  type A11yEngine,
  axeEngine,
  createAxeEngine,
  defineA11yEngine,
} from './index.ts';
import '../../../renderers/react/src/typings.ts';

const minimalEngine = defineA11yEngine({
  name: 'minimal',
  run: async () => ({
    violations: [{ id: 'rule', nodes: [{ target: ['#id'] }] }],
    incomplete: [],
    passes: [{ id: 'other' }],
  }),
});

describe('defineA11yEngine', () => {
  it('accepts results with only the required fields', () => {
    expectTypeOf(minimalEngine).toEqualTypeOf<A11yEngine>();
  });

  it('rejects a spread copy of an engine', () => {
    // @ts-expect-error a spread copy loses the brand
    const copy: A11yEngine = { ...minimalEngine, name: 'renamed' };
    expectTypeOf(copy).toEqualTypeOf<A11yEngine>();
  });

  it('rejects results without the required groups', () => {
    defineA11yEngine({
      name: 'broken',
      // @ts-expect-error passes and incomplete are required
      run: async () => ({ violations: [] }),
    });
  });
});

describe('createAxeEngine', () => {
  it('accepts the axe-core module as a custom build', () => {
    expectTypeOf(
      createAxeEngine({
        name: 'axe-acme',
        load: () => import('axe-core').then((axe) => axe.default),
        config: { rules: [{ id: 'region', enabled: true }] },
      })
    ).toEqualTypeOf<A11yEngine>();
  });
});

describe('engine in a CSF factory preview', () => {
  const preview = definePreview({ addons: [a11yAddon({ engine: minimalEngine })] });

  it('accepts an engine in parameters', () => {
    preview.meta({ parameters: { a11y: { engine: axeEngine } } });
  });

  it('rejects a plain object as engine', () => {
    preview.meta({
      parameters: {
        a11y: {
          // @ts-expect-error engines are created with defineA11yEngine
          engine: {
            name: 'plain',
            run: async () => ({ violations: [], incomplete: [], passes: [] }),
          },
        },
      },
    });
  });

  it('rejects a plain object as addon option', () => {
    a11yAddon({
      // @ts-expect-error engines are created with defineA11yEngine
      engine: { name: 'plain', run: async () => ({ violations: [], incomplete: [], passes: [] }) },
    });
  });
});
