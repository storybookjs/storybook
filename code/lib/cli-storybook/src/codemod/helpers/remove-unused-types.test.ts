import { describe, expect, it } from 'vitest';

import { loadCsf, printCsf } from 'storybook/internal/csf-tools';

import { dedent } from 'ts-dedent';

import { getDiff } from '../../../../../core/src/core-server/utils/save-story/getDiff.ts';
import { removeUnusedTypes } from './remove-unused-types.ts';

expect.addSnapshotSerializer({
  serialize: (val: any) => (typeof val === 'string' ? val : val.toString()),
  test: () => true,
});

const unescape = (str: string) => str.replace(/\r\n/g, '\n');

describe('removeUnusedTypes', () => {
  const getTransformed = (source: string) => {
    const csf = loadCsf(source, { makeTitle: () => 'FIXME' }).parse();
    removeUnusedTypes(csf.editor);
    return printCsf(csf).code;
  };

  it('should remove unused Storybook types', async () => {
    const source = dedent`
      import { Button } from './Button';
      import { StoryFn, StoryObj } from '@storybook/react';
      import type { Meta, MetaObj } from '@storybook/react';
      import { type ComponentStory, type ComponentMeta } from '@storybook/react';

      // unused types that should be removed
      type UnusedAlias = Meta<typeof Button>;
      type UnusedAlias2 = StoryObj<typeof Button>;
      type UnusedAlias3 = ComponentStory<typeof Button>;
      type UnusedAlias4 = ComponentMeta<typeof Button>;
      type UnusedDeepType = {
        foo: {
          bar: {
            story: StoryObj<typeof Button>;
          }
        }
      };
      interface UnusedInterface extends Meta {}
      interface UnusedDeepInterface {
        baz: {
          qux: {
            meta: Meta<typeof Button>;
          }
        }
      };

      export default { component: Button };
    `;

    const transformed = getTransformed(source);
    expect(getDiff(unescape(source), unescape(transformed))).toMatchInlineSnapshot(`
      import { Button } from './Button';
        
      - import { StoryFn, StoryObj } from '@storybook/react';
      - import type { Meta, MetaObj } from '@storybook/react';
      - import { type ComponentStory, type ComponentMeta } from '@storybook/react';
      - 
        
        
      - // unused types that should be removed
      - type UnusedAlias = Meta<typeof Button>;
      - type UnusedAlias2 = StoryObj<typeof Button>;
      - type UnusedAlias3 = ComponentStory<typeof Button>;
      - type UnusedAlias4 = ComponentMeta<typeof Button>;
      - type UnusedDeepType = {
      -   foo: {
      -     bar: {
      -       story: StoryObj<typeof Button>;
      -     }
      -   }
      - };
      - interface UnusedInterface extends Meta {}
      - interface UnusedDeepInterface {
      -   baz: {
      -     qux: {
      -       meta: Meta<typeof Button>;
      -     }
      -   }
      - };
      - 
      - 
        export default { component: Button };
    `);
  });

  it('keeps Story when a decorator parameter shares its name and Partial<Story["args"]> uses it', () => {
    const source = dedent`
      import type { StoryObj } from '@storybook/react';
      import { Button } from './Button';

      const meta = {
        component: Button,
        decorators: [(Story) => <Story />],
      };
      type Story = StoryObj<typeof meta>;
      const args: Partial<Story['args']> = {};

      export default meta;
    `;

    const transformed = getTransformed(source);

    expect(transformed).toContain('type Story = StoryObj<typeof meta>');
    expect(transformed).toContain("Partial<Story['args']>");
    expect(transformed).toContain('StoryObj');
  });

  it('removes Story when a standalone callback parameter is its only namesake', () => {
    const source = dedent`
      import type { StoryObj } from '@storybook/react';

      const withTheme = (Story) => <Story />;
      type Story = StoryObj;

      export default {};
    `;

    const transformed = getTransformed(source);

    expect(transformed).not.toContain('type Story');
    expect(transformed).not.toContain('StoryObj');
    expect(transformed).toContain('const withTheme = (Story) =>');
  });

  it('keeps Partial<Story["args"]> beside a standalone callback parameter named Story', () => {
    const source = dedent`
      import type { StoryObj } from '@storybook/react';

      const withTheme = (Story = null) => <Story />;
      type Story = StoryObj;
      const args: Partial<Story['args']> = {};

      export default {};
    `;

    const transformed = getTransformed(source);

    expect(transformed).toContain('type Story = StoryObj');
    expect(transformed).toContain("Partial<Story['args']>");
    expect(transformed).toContain('const withTheme = (Story = null) =>');
  });

  it('removes Story when a decorator parameter is its only namesake', () => {
    const source = dedent`
      import type { StoryObj } from '@storybook/react';

      const meta = {
        decorators: [(Story) => <Story />],
      };
      type Story = StoryObj<typeof meta>;

      export default meta;
    `;

    const transformed = getTransformed(source);

    expect(transformed).not.toContain('type Story');
    expect(transformed).not.toContain('StoryObj');
    expect(transformed).toContain('(Story) =>');
  });

  it('should not remove used Storybook types', async () => {
    const source = dedent`
      // Nothing in this file should be removed or modified
      import { StoryFn, StoryObj, ComponentStory, Meta, MetaObj, ComponentMeta } from '@storybook/react';
      import { Button } from './Button';

      type Alias = StoryFn<typeof Button>;
      type Alias2 = Alias & { b: string };
      type Story = StoryObj & { a: string };
      type DeepType = {
        foo: {
          bar: {
            story: ComponentStory<typeof Button>;
          }
        }
      };
      interface Interface extends Meta {}
      interface DeepInterface {
        baz: {
          qux: {
            meta: MetaObj<typeof Button>;
          }
        }
      };
      const X: ComponentMeta = {}

      function foo(a: Story, c: DeepType, d: Interface, e: DeepInterface){}

      export default {};
    `;

    const transformed = getTransformed(source);

    expect(unescape(transformed)).toEqual(unescape(source));
  });
});
