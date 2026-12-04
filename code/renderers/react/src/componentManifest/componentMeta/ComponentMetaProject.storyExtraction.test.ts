import { describe, expect, it } from 'vitest';

import { inferControls } from 'storybook/internal/preview-api';

import { dedent } from 'ts-dedent';

import { extractArgTypesFromComponentMeta } from '../../docgen/buildDocgen.ts';
import { extract, extractFromStory } from './componentMetaExtractor.test-helpers.ts';

function enumControl(meta: { props: Record<string, unknown> } | undefined, prop: string) {
  const argTypes = extractArgTypesFromComponentMeta(
    meta as Parameters<typeof extractArgTypesFromComponentMeta>[0]
  );
  return inferControls({
    argTypes: argTypes ?? {},
    parameters: { __isArgsStory: true },
  })[prop];
}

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

  it('generic component documents its type parameters', async () => {
    const entry = await extractFromStory(
      {
        'path1/GenericList.tsx': dedent`
          import React from 'react';
          interface ListProps<T> {
            /** The items to render */
            items: T[];
            /** Render function for each item */
            renderItem: (item: T) => React.ReactNode;
            /** Optional label above the list */
            title?: string;
          }
          export function GenericList<T>(props: ListProps<T>) {
            return <ul>{props.items.map(props.renderItem)}</ul>;
          }
        `,
        'path1/GenericList.stories.tsx': dedent`
          import React from 'react';
          import { GenericList } from './GenericList';
          export default { component: GenericList };
          export const StringList = () => (
            <GenericList items={['a', 'b']} renderItem={(s) => <li>{s}</li>} />
          );
        `,
      },
      'path1/GenericList.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'GenericList',
      exportName: 'GenericList',
      props: {
        items: {
          type: { name: 'T[]', element: { name: 'T' } },
          required: true,
          description: 'The items to render',
          parent: { name: 'ListProps' },
        },
        renderItem: {
          type: { name: '(item: T) => ReactNode' },
          required: true,
          description: 'Render function for each item',
          parent: { name: 'ListProps' },
        },
        title: {
          type: { name: 'string' },
          required: false,
          description: 'Optional label above the list',
          parent: { name: 'ListProps' },
        },
      },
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

  it('generic component documents its type parameters when the story spreads args', async () => {
    const entry = await extractFromStory(
      {
        'path1/Select.tsx': dedent`
          import React from 'react';
          export type SelectProps<T> = {
            /** The selected value. */
            value: T;
            /** Called with the newly selected value. */
            onChange: (value: T) => void;
            /** Available choices. */
            options: T[];
            /** Optional per-option label formatter. */
            getLabel?: (option: T) => string;
            /** Static title */
            title?: string;
          };
          export const Select = <T,>(props: SelectProps<T>) => <div>{props.title}</div>;
        `,
        'path1/Select.stories.tsx': dedent`
          import React from 'react';
          import { Select, type SelectProps } from './Select';
          const args: SelectProps<unknown> = {
            value: 'a',
            options: ['a', 'b'],
            onChange: () => {},
          };
          export default { component: Select };
          export const Default = () => <Select {...args} onChange={(value) => value} />;
        `,
      },
      'path1/Select.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'Select',
      props: {
        value: { type: { name: 'T' }, required: true, description: 'The selected value.' },
        onChange: {
          type: { name: '(value: T) => void' },
          required: true,
          description: 'Called with the newly selected value.',
        },
        options: {
          type: { name: 'T[]', element: { name: 'T' } },
          required: true,
          description: 'Available choices.',
        },
        getLabel: {
          type: { name: '(option: T) => string' },
          required: false,
          description: 'Optional per-option label formatter.',
        },
        title: { type: { name: 'string' }, required: false, description: 'Static title' },
      },
    });
  });

  it('generic forwardRef function type documents its type parameters', async () => {
    const entry = await extractFromStory(
      {
        'path1/SelectForward.tsx': dedent`
          import React from 'react';
          interface SelectProps<T> {
            value: T;
            onChange: (value: T) => void;
          }
          export const SelectForward = React.forwardRef(function SelectForward<T>(
            props: SelectProps<T>,
            ref: React.Ref<HTMLSelectElement>
          ) {
            return <select ref={ref} />;
          }) as <T>(
            props: SelectProps<T> & React.RefAttributes<HTMLSelectElement>
          ) => React.ReactElement | null;
        `,
        'path1/SelectForward.stories.tsx': dedent`
          import React from 'react';
          import { SelectForward } from './SelectForward';
          export default { component: SelectForward };
          export const Default = () => <SelectForward value="a" onChange={() => {}} />;
        `,
      },
      'path1/SelectForward.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T' }, required: true },
        onChange: { type: { name: '(value: T) => void' }, required: true },
      },
    });
  });

  it('generic component folds keyof of a type parameter to its constraint', async () => {
    const entry = await extractFromStory(
      {
        'path1/RowView.tsx': dedent`
          import React from 'react';
          interface RowProps<T extends { id: string }> {
            item: T;
            sortBy: keyof T;
          }
          export function RowView<T extends { id: string }>(props: RowProps<T>) {
            return <div>{props.sortBy}</div>;
          }
        `,
        'path1/RowView.stories.tsx': dedent`
          import React from 'react';
          import { RowView } from './RowView';
          export default { component: RowView };
          export const Default = () => <RowView item={{ id: '1', name: 'a' }} sortBy="name" />;
        `,
      },
      'path1/RowView.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        item: { type: { name: '{ id: string; }' }, required: true },
        sortBy: { type: { name: 'string | number | symbol' }, required: true },
      },
    });
  });

  it('pre-specialized component documents the substituted type', async () => {
    const entry = await extractFromStory(
      {
        'path1/StringSelect.tsx': dedent`
          import React from 'react';
          interface SelectProps<T> {
            /** The selected value. */
            value: T;
            /** Static title */
            title?: string;
          }
          export function Select<T>(props: SelectProps<T>) {
            return <div>{props.title}</div>;
          }
          export const StringSelect = Select<string>;
        `,
        'path1/StringSelect.stories.tsx': dedent`
          import React from 'react';
          import { StringSelect } from './StringSelect';
          export default { component: StringSelect };
          export const Default = () => <StringSelect value="a" title="Name" />;
        `,
      },
      'path1/StringSelect.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      displayName: 'StringSelect',
      props: {
        value: { type: { name: 'string' }, required: true, description: 'The selected value.' },
        title: { type: { name: 'string' }, required: false, description: 'Static title' },
      },
    });
  });

  it('generic union component documents type parameters on each variant', async () => {
    const entry = await extractFromStory(
      {
        'path1/Choice.tsx': dedent`
          import React from 'react';
          type ChoiceProps<T> =
            | { kind: 'one'; value: T }
            | { kind: 'many'; values: T[] };
          export function Choice<T>(props: ChoiceProps<T>) {
            return <div>{props.kind}</div>;
          }
        `,
        'path1/Choice.stories.tsx': dedent`
          import React from 'react';
          import { Choice } from './Choice';
          export default { component: Choice };
          export const One = () => <Choice kind="one" value="a" />;
        `,
      },
      'path1/Choice.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        kind: {
          required: true,
          type: {
            name: 'enum',
            value: expect.arrayContaining([{ value: '"one"' }, { value: '"many"' }]),
          },
        },
        value: { type: { name: 'T' }, required: false },
        values: { type: { name: 'T[]', element: { name: 'T' } }, required: false },
      },
    });
  });

  it('args-only story documents a constrained type parameter as its constraint', async () => {
    const entry = await extract(
      'Limited',
      dedent`
        import React from 'react';
        export function Limited<T extends 'a' | 'b'>(props: { value: T }) {
          return <div>{props.value}</div>;
        }
      `
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: {
          required: true,
          type: {
            name: 'enum',
            raw: '"a" | "b"',
            value: [{ value: '"a"' }, { value: '"b"' }],
          },
        },
      },
    });
    expect(enumControl(entry.component?.reactComponentMeta, 'value')).toMatchObject({
      type: { name: 'enum', value: ['a', 'b'] },
      control: { type: 'radio' },
      options: ['a', 'b'],
    });
  });

  it('jsx story documents a generic component with a recursive function prop', async () => {
    const entry = await extractFromStory(
      {
        'path1/Example.tsx': dedent`
          import React from 'react';
          export type Chain<U> = () => Chain<U[]>;
          export type Loop = () => Loop;
          export function Example<T>(props: { value: T; chain: Chain<string>; loop: Loop }) {
            return <div>{props.value}</div>;
          }
        `,
        'path1/Example.stories.tsx': dedent`
          import React from 'react';
          import { Example, type Chain, type Loop } from './Example';
          function chain(): Chain<string> {
            return chain;
          }
          const loop: Loop = () => loop;
          export default { component: Example };
          export const Hello = () => <Example value="hello" chain={chain} loop={loop} />;
        `,
      },
      'path1/Example.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T' }, required: true },
        chain: { type: { name: 'Chain<string>' }, required: true },
        loop: { type: { name: 'Loop' }, required: true },
      },
    });
  });

  it('jsx story keeps a type parameter beside another instantiation of the same alias', async () => {
    const entry = await extractFromStory(
      {
        'path1/Example.tsx': dedent`
          import React from 'react';
          export type Fn<X> = (x: X) => void;
          export type Chain<U> = () => Chain<U[]>;
          export function Example<T>(props: {
            value: T;
            returned: (a: Fn<string>) => Fn<T>;
            paired: (a: Fn<string>, b: Fn<T>) => void;
            tuple: [Fn<string>, Fn<T>];
            nested: Fn<Fn<T>>;
            chain: Chain<T>;
          }) {
            return <div>{String(props.value)}</div>;
          }
        `,
        'path1/Example.stories.tsx': dedent`
          import React from 'react';
          import { Example, type Chain, type Fn } from './Example';
          const identity: Fn<string> = () => {};
          const returned = (input: Fn<string>): Fn<string> => input;
          const paired: (left: Fn<string>, right: Fn<string>) => void = () => {};
          const nested: Fn<Fn<string>> = () => {};
          const chain = (): Chain<string> => chain;
          export default { component: Example };
          export const Hello = () => (
            <Example
              value="hello"
              returned={returned}
              paired={paired}
              tuple={[identity, identity]}
              nested={nested}
              chain={chain}
            />
          );
        `,
      },
      'path1/Example.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T' }, required: true },
        returned: { type: { name: '(a: Fn<string>) => Fn<T>' }, required: true },
        paired: { type: { name: '(a: Fn<string>, b: Fn<T>) => void' }, required: true },
        tuple: { type: { name: '[Fn<string>, Fn<T>]' }, required: true },
        nested: { type: { name: 'Fn<Fn<T>>' }, required: true },
        chain: { type: { name: 'Chain<T>' }, required: true },
      },
    });
  });

  it('jsx story documents Partial and Record of a type parameter from the story usage', async () => {
    const entry = await extractFromStory(
      {
        'path1/Example.tsx': dedent`
          import React from 'react';
          export function Example<T extends { id: string }>(props: {
            value: T;
            partial: Partial<T>;
            record: Record<string, T>;
          }) {
            return <div>{props.value.id}</div>;
          }
        `,
        'path1/Example.stories.tsx': dedent`
          import React from 'react';
          import { Example } from './Example';
          export default { component: Example };
          export const Hello = () => (
            <Example value={{ id: '1', name: 'a' }} partial={{ id: '1' }} record={{ a: { id: '1', name: 'a' } }} />
          );
        `,
      },
      'path1/Example.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta?.props).toMatchObject({
      value: { type: { name: '{ id: string; }' } },
      partial: { type: { name: 'Partial<{ id: string; name: string; }>' } },
      record: { type: { name: 'Record<string, { id: string; name: string; }>' } },
    });
  });

  it('jsx story documents a branching recursive generic interface', async () => {
    const entry = await extractFromStory(
      {
        'path1/Example.tsx': dedent`
          import React from 'react';
          export interface Tree<U> {
            (a: Tree<U[]>, b: Tree<[U]>): void;
          }
          export function Example<T>(props: { value: T; tree: Tree<string>; node: Tree<T> }) {
            return <div>{String(props.value)}</div>;
          }
        `,
        'path1/Example.stories.tsx': dedent`
          import React from 'react';
          import { Example, type Tree } from './Example';
          const tree: Tree<string> = () => {};
          const node: Tree<string> = () => {};
          export default { component: Example };
          export const Hello = () => <Example value="hello" tree={tree} node={node} />;
        `,
      },
      'path1/Example.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T' }, required: true },
        tree: { type: { name: 'Tree<string>' }, required: true },
        node: { type: { name: 'Tree<T>' }, required: true },
      },
    });
  });

  it('jsx story keeps a constrained type parameter as an enum control', async () => {
    const entry = await extractFromStory(
      {
        'path1/Limited.tsx': dedent`
          import React from 'react';
          export function Limited<T extends 'a' | 'b'>(props: { value: T }) {
            return <div>{props.value}</div>;
          }
        `,
        'path1/Limited.stories.tsx': dedent`
          import React from 'react';
          import { Limited } from './Limited';
          export default { component: Limited };
          export const A = () => <Limited value="a" />;
        `,
      },
      'path1/Limited.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: {
          required: true,
          type: {
            name: 'enum',
            raw: '"a" | "b"',
            value: [{ value: '"a"' }, { value: '"b"' }],
          },
        },
      },
    });
    expect(enumControl(entry.component?.reactComponentMeta, 'value')).toMatchObject({
      type: { name: 'enum', value: ['a', 'b'] },
      control: { type: 'radio' },
      options: ['a', 'b'],
    });
  });

  it('generic union documents every variant of a shared prop', async () => {
    const entry = await extractFromStory(
      {
        'path1/Amount.tsx': dedent`
          import React from 'react';
          type AmountProps<T> = { kind: 'one'; value: T } | { kind: 'many'; value: T[] };
          export function Amount<T>(props: AmountProps<T>) {
            return <div>{props.kind}</div>;
          }
        `,
        'path1/Amount.stories.tsx': dedent`
          import React from 'react';
          import { Amount } from './Amount';
          export default { component: Amount };
          export const One = () => <Amount kind="one" value="a" />;
        `,
      },
      'path1/Amount.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T | T[]' }, required: true },
      },
    });
  });

  it('destructured generic component keeps type parameters, defaults, and rest props', async () => {
    const entry = await extractFromStory(
      {
        'path1/List.tsx': dedent`
          import React from 'react';
          interface ListProps<T> {
            value: T;
            items?: T[];
            id?: string;
          }
          export function List<T>({ value, items = [], ...rest }: ListProps<T>) {
            return <div>{rest.id}{String(value)}{items.length}</div>;
          }
        `,
        'path1/List.stories.tsx': dedent`
          import React from 'react';
          import { List } from './List';
          export default { component: List };
          export const Default = () => <List value="a" id="row" />;
        `,
      },
      'path1/List.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T' }, required: true },
        items: {
          type: { name: 'T[]', element: { name: 'T' } },
          required: false,
          defaultValue: { value: '[]' },
        },
        id: { type: { name: 'string' }, required: false },
      },
    });
  });

  it('memo wrapped generic component documents its type parameter', async () => {
    const entry = await extractFromStory(
      {
        'path1/MemoSelect.tsx': dedent`
          import React from 'react';
          function Select<T>(props: { value: T }) {
            return <div>{String(props.value)}</div>;
          }
          export const MemoSelect = React.memo(Select) as typeof Select;
        `,
        'path1/MemoSelect.stories.tsx': dedent`
          import React from 'react';
          import { MemoSelect } from './MemoSelect';
          export default { component: MemoSelect };
          export const Default = () => <MemoSelect value="a" />;
        `,
      },
      'path1/MemoSelect.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T' }, required: true },
      },
    });
  });

  it('explicit jsx type argument still documents the type parameter', async () => {
    const entry = await extractFromStory(
      {
        'path1/Count.tsx': dedent`
          import React from 'react';
          export function Count<T>(props: { value: T }) {
            return <div>{String(props.value)}</div>;
          }
        `,
        'path1/Count.stories.tsx': dedent`
          import React from 'react';
          import { Count } from './Count';
          export default { component: Count };
          export const One = () => <Count<number> value={1} />;
        `,
      },
      'path1/Count.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        value: { type: { name: 'T' }, required: true },
      },
    });
  });

  it('polymorphic function documents its element type parameter', async () => {
    const entry = await extractFromStory(
      {
        'path1/Box.tsx': dedent`
          import React from 'react';
          type LinkProps = {
            /** Destination */
            href?: string;
          };
          export function Box<C extends 'div' | 'a' = 'div'>(
            props: { as?: C; label: string } & (C extends 'a' ? LinkProps : {})
          ) {
            return <div>{props.label}</div>;
          }
        `,
        'path1/Box.stories.tsx': dedent`
          import React from 'react';
          import { Box } from './Box';
          export default { component: Box };
          export const Link = () => <Box as="a" href="/docs" label="Docs" />;
        `,
      },
      'path1/Box.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        as: {
          type: {
            name: 'enum',
            raw: '"a" | "div"',
            value: [{ value: '"a"' }, { value: '"div"' }],
          },
          required: false,
        },
        label: { type: { name: 'string' }, required: true },
        href: { type: { name: 'string' }, required: false, description: 'Destination' },
      },
    });
  });

  it('polymorphic interface call signature keeps the element from the story', async () => {
    const entry = await extractFromStory(
      {
        'path1/PolyButton.tsx': dedent`
          import React from 'react';
          type Merge<A, B> = Omit<A, keyof B> & B;
          interface PolymorphicForwardRefComponent<
            DefaultElement extends React.ElementType,
            OwnProps = {}
          > extends React.ForwardRefExoticComponent<
            Merge<React.ComponentPropsWithRef<DefaultElement>, OwnProps & { as?: DefaultElement }>
          > {
            <As extends React.ElementType = DefaultElement>(
              props: Merge<React.ComponentPropsWithRef<As>, OwnProps & { as?: As }>
            ): React.ReactElement | null;
          }
          interface ButtonProps {
            /** Button variant style */
            variant?: 'default' | 'primary';
          }
          export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>((props, ref) => (
            <button ref={ref} />
          )) as PolymorphicForwardRefComponent<'button', ButtonProps>;
        `,
        'path1/PolyButton.stories.tsx': dedent`
          import React from 'react';
          import { Button } from './PolyButton';
          export default { component: Button };
          export const Link = () => <Button as="a" variant="primary" />;
        `,
      },
      'path1/PolyButton.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        as: { type: { name: 'enum', value: [{ value: '"a"' }] } },
        variant: {
          description: 'Button variant style',
          type: {
            name: 'enum',
            value: expect.arrayContaining([{ value: '"default"' }, { value: '"primary"' }]),
          },
        },
      },
    });
    expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('className');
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
