import { describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import { extractFromStory } from './componentMetaExtractor.test-helpers.ts';

describe('prop extraction via story JSX', () => {
  it('simple named export', async () => {
    const entry = await extractFromStory(
      {
        'path1/Button.tsx': dedent`
          import React from 'react';
          interface ButtonProps {
            /** The button label */
            label: string;
            variant?: 'solid' | 'outline';
            disabled?: boolean;
          }
          export const Button = (props: ButtonProps) => <button>{props.label}</button>;
        `,
        'path1/Button.stories.tsx': dedent`
          import React from 'react';
          import { Button } from './Button';
          export default { component: Button };
          export const Default = () => <Button label="Click me" variant="solid" />;
        `,
      },
      'path1/Button.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'Button',
      exportName: 'Button',
      props: {
        label: {
          type: { name: 'string' },
          required: true,
          description: 'The button label',
          parent: { name: 'ButtonProps' },
        },
        variant: {
          type: {
            name: 'enum',
            value: expect.arrayContaining([{ value: '"solid"' }, { value: '"outline"' }]),
          },
          required: false,
          parent: { name: 'ButtonProps' },
        },
        disabled: {
          type: { name: 'boolean' },
          required: false,
          parent: { name: 'ButtonProps' },
        },
      },
    });
  });

  // A story's type arguments are its own inference, not the component's API. They are documented
  // only when they decide which props exist.
  const select = dedent`
    export type SelectProps<T> = { value: T; options: T[]; onChange: (value: T) => void };
    export function Select<T>(props: SelectProps<T>) { return null; }
  `;
  it.each([
    {
      story: 'spreads its args',
      component: select,
      jsx: `<Select {...args} />`,
      props: { value: 'T', options: 'T[]', onChange: '(value: T) => void' },
    },
    {
      story: 'passes literals',
      component: select,
      jsx: `<Select value="a" options={['a', 'b']} onChange={() => {}} />`,
      props: { value: 'T', options: 'T[]', onChange: '(value: T) => void' },
    },
    {
      story: 'passes one value of a constrained type parameter',
      component: `export function Select<T extends 'sm' | 'lg'>(props: { size?: T; onSize: (size: T) => void }) { return null; }`,
      jsx: `<Select size="sm" onSize={() => {}} />`,
      props: { size: '"lg" | "sm"', onSize: '(size: T) => void' },
    },
    {
      story: 'renders a generic class',
      component: `import React from 'react';
        export class Select<T> extends React.Component<{ value: T }> { render() { return null; } }`,
      jsx: `<Select value={1} />`,
      props: { value: 'T' },
    },
    {
      story: 'renders a component that fixes the type argument itself',
      component: `function Generic<T>(props: { value: T }) { return null; }
        export const Select = Generic<string>;`,
      jsx: `<Select value="a" />`,
      props: { value: 'string' },
    },
    {
      story: 'picks one of two signatures that share a declaration',
      component: `import React from 'react';
        type Pick = React.FC<{ multiple: true; value: string[] }> & React.FC<{ multiple?: false; value: string }>;
        export const Select = (() => null) as unknown as Pick;`,
      jsx: `<Select value="a" />`,
      props: { multiple: 'false', value: 'string' },
    },
    {
      story: 'picks the variant of a polymorphic component',
      component: `type Variants = { link: { href: string }; button: { onPress: () => void } };
        export function Select<K extends keyof Variants = 'button'>(props: { as?: K } & Variants[K]) { return null; }`,
      jsx: `<Select as="link" href="/docs" />`,
      props: { as: '"link"', href: 'string' },
    },
  ])('a story that $story documents $props', async ({ component, jsx, props }) => {
    const entry = await extractFromStory(
      {
        'generic/Select.tsx': component,
        'generic/Select.stories.tsx': dedent`
          import React from 'react';
          import { Select } from './Select';
          export default { component: Select };
          export const Story = (args: React.ComponentProps<typeof Select>) => ${jsx};
        `,
      },
      'generic/Select.stories.tsx'
    );

    const documented = Object.entries(entry.component?.reactComponentMeta?.props ?? {}).map(
      ([name, prop]) => [name, prop.type.raw ?? prop.type.name]
    );
    expect(Object.fromEntries(documented)).toEqual(props);
  });

  it.each([
    ['T extends string = string', '<Select value="a" options={[]} />', 'T extends string = string'],
    ['T extends string = string', 'null', 'T extends string = string'],
    [
      'const T extends string = string, U extends T = T',
      'null',
      'T extends string = string, U extends T = T',
    ],
  ])('documents parameters <%s> with %s', async (params, jsx, expected) => {
    const entry = await extractFromStory(
      {
        'params/Select.tsx': `export function Select<${params}>(props: {value:T; options:T[]}) {return null;}`,
        'params/Select.stories.tsx': `import {Select} from './Select'; export default {component: Select}; export const Basic = () => ${jsx};`,
      },
      'params/Select.stories.tsx'
    );
    expect(entry.component?.reactComponentMeta).toMatchObject({
      typeParams: expected,
      props: {
        value: { type: { name: 'string', declared: 'T' } },
        options: { type: { name: 'T[]' } },
      },
    });
  });

  it.each(['<Select nullable={null} key2="id" />', 'null'])(
    'keeps references to a constrained parameter in compound types with %s',
    async (jsx) => {
      const entry = await extractFromStory(
        {
          'compound/Select.tsx': dedent`
            export function Select<T extends { id: string }>(props: {
              nullable: T | null;
              key2: keyof T;
              plain?: T;
            }) { return null; }
          `,
          'compound/Select.stories.tsx': dedent`
            import { Select } from './Select';
            export default { component: Select };
            export const Basic = () => ${jsx};
          `,
        },
        'compound/Select.stories.tsx'
      );
      expect(entry.component?.reactComponentMeta).toMatchObject({
        typeParams: 'T extends { id: string }',
        props: {
          nullable: { type: { declared: 'T | null' } },
          key2: { type: { declared: 'keyof T' } },
          plain: { type: { declared: 'T' } },
        },
      });
    }
  );

  it('generic component whose story infers its type arguments keeps its docs', async () => {
    const entry = await extractFromStory(
      {
        'generic/Select.tsx': dedent`
          interface SelectProps<T> {
            /** The selected value */
            value: T;
            size?: 'sm' | 'lg';
          }
          export function Select<T>({ value, size = 'sm' }: SelectProps<T>) { return null; }
        `,
        'generic/Select.stories.tsx': dedent`
          import React from 'react';
          import { Select } from './Select';
          export default { component: Select };
          export const Story = () => <Select value="a" />;
        `,
      },
      'generic/Select.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta?.props).toMatchObject({
      value: {
        type: { name: 'T' },
        required: true,
        description: 'The selected value',
        parent: { name: 'SelectProps' },
      },
      size: { required: false, defaultValue: { value: "'sm'" }, parent: { name: 'SelectProps' } },
    });
  });

  it('generic component with an args story (TypeScript keeps the type parameters)', async () => {
    const entry = await extractFromStory(
      {
        'path1/SortableList.tsx': dedent`
          import React from 'react';
          interface SortableListProps<T> {
            items: T[];
            /** The property to sort the items by */
            sortBy: keyof T;
            /** The item to highlight */
            selected?: T | null;
          }
          export function SortableList<T>(props: SortableListProps<T>) {
            return <ul />;
          }
        `,
        'path1/SortableList.stories.tsx': dedent`
          import { SortableList } from './SortableList';
          export default { component: SortableList };
          export const Default = { args: { items: [], sortBy: 'id' } };
        `,
      },
      'path1/SortableList.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        sortBy: {
          type: { name: 'string | number | symbol' },
          required: true,
          description: 'The property to sort the items by',
        },
        selected: {
          type: { name: 'T | null | undefined' },
          required: false,
          description: 'The item to highlight',
        },
      },
    });
  });

  it('forwardRef component', async () => {
    const entry = await extractFromStory(
      {
        'path1/ForwardRefButton.tsx': dedent`
          import React from 'react';
          interface FRButtonProps {
            /** Button text */
            text: string;
            size?: 'sm' | 'md' | 'lg';
          }
          export const ForwardRefButton = React.forwardRef<HTMLButtonElement, FRButtonProps>(
            (props, ref) => <button ref={ref}>{props.text}</button>
          );
        `,
        'path1/ForwardRefButton.stories.tsx': dedent`
          import React from 'react';
          import { ForwardRefButton } from './ForwardRefButton';
          export default { component: ForwardRefButton };
          export const Default = () => <ForwardRefButton text="Hello" size="md" />;
        `,
      },
      'path1/ForwardRefButton.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'ForwardRefButton',
      exportName: 'ForwardRefButton',
      props: {
        text: {
          type: { name: 'string' },
          required: true,
          description: 'Button text',
          parent: { name: 'FRButtonProps' },
        },
        size: {
          type: {
            name: 'enum',
            value: expect.arrayContaining([
              { value: '"md"' },
              { value: '"sm"' },
              { value: '"lg"' },
            ]),
          },
          required: false,
          parent: { name: 'FRButtonProps' },
        },
        key: {
          type: { name: 'Key | null | undefined' },
          required: false,
          parent: { name: 'Attributes' },
        },
        ref: {
          type: { name: 'LegacyRef<HTMLButtonElement> | undefined' },
          required: false,
          parent: { name: 'RefAttributes' },
        },
      },
    });
  });

  it('memo component', async () => {
    const entry = await extractFromStory(
      {
        'path1/MemoButton.tsx': dedent`
          import React from 'react';
          interface MemoButtonProps {
            /** The label */
            label: string;
            color?: string;
          }
          const Inner = (props: MemoButtonProps) => <button>{props.label}</button>;
          export const MemoButton = React.memo(Inner);
        `,
        'path1/MemoButton.stories.tsx': dedent`
          import React from 'react';
          import { MemoButton } from './MemoButton';
          export default { component: MemoButton };
          export const Default = () => <MemoButton label="Click" color="blue" />;
        `,
      },
      'path1/MemoButton.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'MemoButton',
      exportName: 'MemoButton',
      props: {
        label: {
          type: { name: 'string' },
          required: true,
          description: 'The label',
          parent: { name: 'MemoButtonProps' },
        },
        color: {
          type: { name: 'string' },
          required: false,
          parent: { name: 'MemoButtonProps' },
        },
      },
    });
  });

  it('compound component member (Accordion.Root)', async () => {
    const entry = await extractFromStory(
      {
        'path1/Compound.tsx': dedent`
          import React from 'react';
          interface RootProps {
            /** Whether multiple items can be open */
            multiple?: boolean;
          }
          /**
           * Compound root description
           * @summary Compound root summary
           */
          const Root = ({ multiple = true }: RootProps) => <div data-multiple={multiple} />;
          interface ItemProps {
            value: string;
            disabled?: boolean;
          }
          const Item = (props: ItemProps) => <div />;
          export const Accordion = { Root, Item };
        `,
        'path1/Compound.stories.tsx': dedent`
          import React from 'react';
          import { Accordion } from './Compound';
          export default {};
          export const Default = () => (
            <Accordion.Root multiple>
              <Accordion.Item value="a" />
            </Accordion.Root>
          );
        `,
      },
      'path1/Compound.stories.tsx',
      { componentName: 'Accordion.Root' }
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'Accordion.Root',
      exportName: 'Accordion',
      props: {
        multiple: {
          type: { name: 'boolean' },
          required: false,
          description: 'Whether multiple items can be open',
          defaultValue: { value: 'true' },
          parent: { name: 'RootProps' },
        },
      },
    });
  });

  it('namespace import (Popover.Panel)', async () => {
    const entry = await extractFromStory(
      {
        'path1/NamespaceCompound.tsx': dedent`
          import React from 'react';
          interface PanelProps {
            /** Whether the panel is open */
            open?: boolean;
            label: string;
          }
          /**
           * Panel description
           * @summary Panel summary
           */
          export const Panel = ({ open = false, label }: PanelProps) => <div data-open={open}>{label}</div>;
          interface TriggerProps {
            onClick: () => void;
          }
          export const Trigger = (props: TriggerProps) => <button />;
        `,
        'path1/NamespaceCompound.stories.tsx': dedent`
          import React from 'react';
          import * as Popover from './NamespaceCompound';
          export default {};
          export const Default = () => <Popover.Panel open label="hello" />;
        `,
      },
      'path1/NamespaceCompound.stories.tsx',
      { componentName: 'Popover.Panel' }
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'Popover.Panel',
      exportName: 'Panel',
      props: {
        label: {
          type: { name: 'string' },
          required: true,
          parent: { name: 'PanelProps' },
        },
        open: {
          type: { name: 'boolean' },
          required: false,
          description: 'Whether the panel is open',
          defaultValue: { value: 'false' },
          parent: { name: 'PanelProps' },
        },
      },
    });
  });

  it('default-export attached member (Button.Aligner)', async () => {
    const entry = await extractFromStory(
      {
        'path1/AttachedMember.tsx': dedent`
          import React from 'react';
          interface ButtonProps {
            variant?: 'solid' | 'outline';
          }
          const Button = (props: ButtonProps) => <button />;

          interface AlignerProps {
            /** Side to align */
            side?: 'start' | 'end';
          }

          /**
           * Aligner description
           * @summary Aligner summary
           */
          const Aligner = ({ side = 'start' }: AlignerProps) => <div data-side={side} />;

          const ButtonRoot = Button as typeof Button & {
            Aligner: typeof Aligner;
          };
          ButtonRoot.Aligner = Aligner;

          export default ButtonRoot;
        `,
        'path1/AttachedMember.stories.tsx': dedent`
          import React from 'react';
          import Button from './AttachedMember';
          export default { component: Button };
          export const Default = () => <Button.Aligner />;
        `,
      },
      'path1/AttachedMember.stories.tsx',
      { componentName: 'Button.Aligner' }
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'Button.Aligner',
      exportName: 'default',
      props: {
        side: {
          type: {
            name: 'enum',
            value: expect.arrayContaining([{ value: '"start"' }, { value: '"end"' }]),
          },
          required: false,
          description: 'Side to align',
          defaultValue: { value: "'start'" },
          parent: { name: 'AlignerProps' },
        },
      },
    });
  });

  it('default export', async () => {
    const entry = await extractFromStory(
      {
        'path1/DefaultExport.tsx': dedent`
          import React from 'react';
          interface HeaderProps {
            /** The title text */
            title: string;
            subtitle?: string;
          }
          const Header = (props: HeaderProps) => <header>{props.title}</header>;
          export default Header;
        `,
        'path1/DefaultExport.stories.tsx': dedent`
          import React from 'react';
          import Header from './DefaultExport';
          export default { component: Header };
          export const Default = () => <Header title="Welcome" subtitle="Hi" />;
        `,
      },
      'path1/DefaultExport.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'Header',
      exportName: 'default',
      props: {
        title: {
          type: { name: 'string' },
          required: true,
          description: 'The title text',
          parent: { name: 'HeaderProps' },
        },
        subtitle: {
          type: { name: 'string' },
          required: false,
          parent: { name: 'HeaderProps' },
        },
      },
    });
  });
});
