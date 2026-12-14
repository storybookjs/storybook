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

  it('removes an unused story type that shares a name with a decorator parameter', () => {
    const source = dedent`
      import type { StoryObj } from '@storybook/react-native';
      type Story = StoryObj;
      export default { decorators: [(Story) => <Story />] };
    `;

    expect(getTransformed(source)).toMatchInlineSnapshot(
      `export default { decorators: [(Story) => <Story />] };`
    );
  });

  it.each(['(Story = Fallback) => null', '(...Story) => null'])(
    'ignores the parameter declaration in %s',
    (decorator) => {
      const source = dedent`
        import type { StoryObj } from '@storybook/react-native';
        type Story = StoryObj;
        export default { decorators: [${decorator}] };
      `;

      expect(getTransformed(source)).toBe(`export default { decorators: [${decorator}] };`);
    }
  );

  it('keeps a referenced type even when a value has the same name', () => {
    const source = dedent`
      import type { StoryObj } from '@storybook/react-native';
      const Story = 1;
      type Story = StoryObj;
      export type Preserved = Story;
      export default {};
    `;

    expect(getTransformed(source)).toBe(source);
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
