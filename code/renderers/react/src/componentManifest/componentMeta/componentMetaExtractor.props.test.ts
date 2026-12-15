import { describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import { extract, extractFromStory } from './componentMetaExtractor.test-helpers.ts';

describe('prop extraction', () => {
  it('leaves out a prop marked @ignore, like builder docgen did', async () => {
    const entry = await extract(
      'Button',
      dedent`
        import React from 'react';
        interface ButtonProps {
          /** Shown. */
          label: string;
          /**
           * Should not be visible since it's ignored.
           *
           * @ignore
           */
          internal: string;
        }
        export const Button = (props: ButtonProps) => <button />;
      `
    );

    expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toEqual(['label']);
  });

  describe('basic types', () => {
    it('extracts string, number, and boolean props', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface ButtonProps {
            label: string;
            count: number;
            disabled?: boolean;
          }
          export const Button = (props: ButtonProps) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          label: { type: { name: 'string' }, required: true },
          count: { type: { name: 'number' }, required: true },
          disabled: { required: false },
        },
      });
    });

    it('extracts function prop types', async () => {
      const entry = await extract(
        'Form',
        dedent`
          import React from 'react';
          interface Props {
            onClick: () => void;
            onChange: (value: string) => void;
            onSubmit: (event: React.FormEvent) => Promise<void>;
          }
          export const Form = (props: Props) => <form />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          onClick: { type: { name: '() => void' } },
          onChange: { type: { name: '(value: string) => void' } },
          onSubmit: { type: { name: '(event: FormEvent<Element>) => Promise<void>' } },
        },
      });
    });

    it('extracts array prop types', async () => {
      const entry = await extract(
        'List',
        dedent`
          import React from 'react';
          interface Props {
            items: string[];
            matrix: number[][];
            nodes: Array<React.ReactNode>;
            tags?: readonly string[];
            kinds: ('a' | 'b')[];
            flags: boolean[];
            selected: string[] | null;
            pair: [string, number];
          }
          export const List = (props: Props) => <ul />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          items: { type: { name: 'string[]', element: { name: 'string' } } },
          matrix: {
            type: {
              name: 'number[][]',
              element: { name: 'number[]', element: { name: 'number' } },
            },
          },
          nodes: { type: { name: 'ReactNode[]', element: { name: 'ReactNode' } } },
          tags: { type: { name: 'readonly string[]', element: { name: 'string' } } },
          kinds: {
            type: {
              name: '("a" | "b")[]',
              element: {
                name: 'enum',
                raw: '"a" | "b"',
                value: [{ value: '"a"' }, { value: '"b"' }],
              },
            },
          },
          flags: { type: { name: 'boolean[]', element: { name: 'boolean' } } },
          selected: { type: { name: 'string[] | null', element: { name: 'string' } } },
        },
      });
      expect(entry.component?.reactComponentMeta?.props.pair.type).toEqual({
        name: '[string, number]',
      });
    });

    it('extracts nested object props', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Theme {
            colors: { primary: string; secondary: string };
            spacing: number;
          }
          interface Props { theme: Theme; label: string }
          export const Button = (props: Props) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          theme: { type: { name: 'Theme' } },
          label: { type: { name: 'string' } },
        },
      });
    });

    it('extracts React.ReactNode and React.ReactElement', async () => {
      const entry = await extract(
        'Card',
        dedent`
          import React from 'react';
          interface Props {
            children: React.ReactNode;
            icon: React.ReactElement;
            header?: React.ReactNode;
          }
          export const Card = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          children: { type: { name: 'ReactNode' } },
          icon: { type: { name: 'ReactElement<any, string | JSXElementConstructor<any>>' } },
          header: { type: { name: 'ReactNode' } },
        },
      });
    });

    it('extracts tuple, Record, and indexed access types', async () => {
      const entry = await extract(
        'Comp',
        dedent`
          import React from 'react';
          interface Config { theme: { color: string; size: number } }
          interface Props {
            point: [number, number];
            cells: Record<string, number>;
            theme: Config['theme'];
          }
          export const Comp = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          point: { type: { name: '[number, number]' } },
          cells: { type: { name: 'Record<string, number>' } },
          theme: { type: { name: '{ color: string; size: number; }' } },
        },
      });
    });
  });

  describe('union types', () => {
    it('extracts string literal union as enum', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Props { size: 'small' | 'medium' | 'large' }
          export const Button = (props: Props) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          size: {
            type: {
              name: 'enum',
              value: expect.arrayContaining([
                { value: '"small"' },
                { value: '"medium"' },
                { value: '"large"' },
              ]),
            },
          },
        },
      });
    });

    it('lists enum members in declared order whatever the checker met first', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          type Tone = 'neutral' | 'info' | 'error';
          interface Props {
            first: 'large' | 'error' | 'small';
            size: 'small' | 'medium' | 'large';
            tone: Tone | 'custom';
            columns: 3 | 1 | 2;
            offset: 2 | -1 | 0;
          }
          export const Button = (props: Props) => <button />;
        `
      );

      const props = entry.component?.reactComponentMeta?.props;
      expect(props?.size.type.raw).toBe('"small" | "medium" | "large"');
      expect(props?.size.type.value).toEqual([
        { value: '"small"' },
        { value: '"medium"' },
        { value: '"large"' },
      ]);
      expect(props?.tone.type.raw).toBe('"neutral" | "info" | "error" | "custom"');
      expect(props?.columns.type.raw).toBe('3 | 1 | 2');
      expect(props?.offset.type.raw).toBe('2 | -1 | 0');
    });

    it('keeps the members of a TypeScript enum', async () => {
      const entry = await extract(
        'Row',
        dedent`
          import React from 'react';
          export enum CallStates { DONE = 'done', ERROR = 'error', ACTIVE = 'active' }
          interface Props { status: CallStates }
          export const Row = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta?.props.status.type).toMatchObject({
        name: 'enum',
        raw: 'CallStates.DONE | CallStates.ERROR | CallStates.ACTIVE',
      });
    });

    it.each([{ earlier: '' }, { earlier: 'pre: E2.C;' }])(
      'lists the members of two enums in one order, with the earlier prop "$earlier"',
      async ({ earlier }) => {
        const entry = await extract(
          'Row',
          dedent`
            import React from 'react';
            enum E1 { A = 3, B = 1 }
            enum E2 { C = 2, D = 0 }
            interface Props { ${earlier} kind: E1 | E2 }
            export const Row = (props: Props) => <div />;
          `
        );

        expect(
          entry.component?.reactComponentMeta?.props.kind.type.value?.map(({ value }) => value)
        ).toEqual(['3', '1', '2', '0']);
      }
    );

    it('lists computed enum members by value', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          type Side = 'top' | 'bottom';
          interface Props {
            first: 'top-start' | 'bottom-end';
            placement: Side | \`\${Side}-\${'start' | 'end'}\`;
          }
          export const Button = (props: Props) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta?.props.placement.type.raw).toBe(
        '"top" | "bottom" | "bottom-end" | "bottom-start" | "top-end" | "top-start"'
      );
    });

    it('lists props picked through a mapped type in source order', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          type Early = 'gamma' extends string ? { early: string } : never;
          interface Base { alpha: string; beta: string; gamma: string; delta: string }
          type Props = Early & Omit<Base, 'delta'> & { own: string };
          export const Button = (props: Props) => <button />;
        `
      );

      expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toEqual([
        'early',
        'alpha',
        'beta',
        'gamma',
        'own',
      ]);
    });

    it('extracts optional string literal union as enum', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Props { size?: 'small' | 'medium' | 'large' }
          export const Button = (props: Props) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          size: {
            required: false,
            type: {
              name: 'enum',
              value: expect.arrayContaining([
                { value: '"small"' },
                { value: '"medium"' },
                { value: '"large"' },
              ]),
            },
          },
        },
      });
    });

    it.each([
      {
        name: 'optional string literals',
        input: `size?: 'sm' | 'md' | 'lg' | null`,
        expected: {
          name: 'enum',
          raw: '"sm" | "md" | "lg" | null',
          value: [{ value: '"sm"' }, { value: '"md"' }, { value: '"lg"' }, { value: 'null' }],
        },
      },
      {
        name: 'required string literals',
        input: `size: 'sm' | 'md' | null`,
        expected: {
          name: 'enum',
          raw: '"sm" | "md" | null',
          value: [{ value: '"sm"' }, { value: '"md"' }, { value: 'null' }],
        },
      },
      {
        name: 'number literals',
        input: `columns?: 1 | 2 | null`,
        expected: {
          name: 'enum',
          raw: '1 | 2 | null',
          value: [{ value: '1' }, { value: '2' }, { value: 'null' }],
        },
      },
      {
        name: 'optional booleans',
        input: `active?: boolean | null`,
        expected: {
          name: 'enum',
          raw: 'boolean | null',
          value: [{ value: 'true' }, { value: 'false' }, { value: 'null' }],
        },
      },
      {
        name: 'a single boolean literal',
        input: `active?: true | null`,
        expected: { name: 'true | null | undefined' },
      },
      {
        name: 'an array of string literals',
        input: `sizes?: ('a' | 'b' | null)[]`,
        expected: {
          name: '("a" | "b" | null)[]',
          element: {
            name: 'enum',
            raw: '"a" | "b"',
            value: [{ value: '"a"' }, { value: '"b"' }],
          },
        },
      },
      {
        name: 'an array of booleans',
        input: `flags?: (boolean | null)[]`,
        expected: { name: '(boolean | null)[]', element: { name: 'boolean' } },
      },
      {
        name: 'a lone null with a string',
        input: `value?: string | null`,
        expected: { name: 'string | null | undefined' },
      },
    ])('extracts a union of $name and null', async ({ input, expected }) => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Props { ${input} }
          export const Button = (props: Props) => <button />;
        `
      );

      expect(Object.values(entry.component?.reactComponentMeta?.props ?? {})[0]?.type).toEqual(
        expected
      );
    });

    it('extracts number literal union as enum', async () => {
      const entry = await extract(
        'Grid',
        dedent`
          import React from 'react';
          interface Props { columns: 1 | 2 | 3 | 4 }
          export const Grid = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          columns: {
            type: {
              name: 'enum',
              value: [{ value: '1' }, { value: '2' }, { value: '3' }, { value: '4' }],
            },
          },
        },
      });
    });

    it('extracts TypeScript enum as enum', async () => {
      const entry = await extract(
        'Badge',
        dedent`
          import React from 'react';
          enum Status { Active = 'active', Inactive = 'inactive', Pending = 'pending' }
          interface Props { status: Status }
          export const Badge = (props: Props) => <span />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          status: {
            type: {
              name: 'enum',
              value: [{ value: '"active"' }, { value: '"inactive"' }, { value: '"pending"' }],
            },
          },
        },
      });
    });

    it('extracts template literal type as enum', async () => {
      const entry = await extract(
        'Token',
        dedent`
          import React from 'react';
          type Color = 'red' | 'blue';
          interface Props { token: \`color-\${Color}\` }
          export const Token = (props: Props) => <span />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          token: {
            type: {
              name: 'enum',
              value: expect.arrayContaining([{ value: '"color-red"' }, { value: '"color-blue"' }]),
            },
          },
        },
      });
    });

    it('extracts mixed union as type string, not enum', async () => {
      const entry = await extract(
        'Input',
        dedent`
          import React from 'react';
          interface Props { value: string | number }
          export const Input = (props: Props) => <input />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { value: { type: { name: 'string | number' } } },
      });
    });

    it('collapses true | false to boolean', async () => {
      const entry = await extract(
        'Toggle',
        dedent`
          import React from 'react';
          interface Props { on: true | false }
          export const Toggle = (props: Props) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { on: { type: { name: 'boolean' } } },
      });
    });

    it('preserves nested | undefined in optional multi-member unions', async () => {
      const entry = await extract(
        'Widget',
        dedent`
          import React from 'react';
          type A = { a: string };
          type B = { b: number };
          interface Props {
            config?: Record<string, number | undefined>;
            onChange?: (value: string | undefined) => void;
            handler?: ((x: number) => void) | string;
            combo?: (A & B) | string;
          }
          export const Widget = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          config: { type: { name: 'Record<string, number | undefined>' } },
          onChange: { type: { name: '(value: string | undefined) => void' } },
          handler: { type: { name: 'string | ((x: number) => void) | undefined' } },
          combo: { type: { name: 'string | (A & B) | undefined' } },
        },
      });
    });

    it('collects all props from discriminated union', async () => {
      const entry = await extract(
        'Slider',
        dedent`
          import React from 'react';
          type ControlledProps = { value: number; defaultValue?: never };
          type UncontrolledProps = { value?: never; defaultValue?: number };
          type BaseProps = { min?: number; max?: number; step?: number };
          type Props = BaseProps & (ControlledProps | UncontrolledProps);
          export const Slider: React.FC<Props> = (props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          defaultValue: { required: false },
          max: { required: false },
          min: { required: false },
          step: { required: false },
          value: { required: false },
        },
      });
    });

    it('forces optional when union variant lacks a prop', async () => {
      const entry = await extract(
        'Alert',
        dedent`
          import React from 'react';
          type SuccessProps = { kind: 'success'; message: string; retryable?: never };
          type ErrorProps = { kind: 'error'; message: string; retryable: boolean };
          type Props = SuccessProps | ErrorProps;
          export const Alert: React.FC<Props> = (props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          kind: { required: true },
          message: { required: true },
          retryable: { required: false },
        },
      });
    });

    it('merges same-named prop types across union members', async () => {
      const entry = await extract(
        'Component',
        dedent`
          import React from 'react';
          interface BaseProps { variant?: 'a' | 'b' }
          interface VariantAProps extends BaseProps {
            variant?: 'a';
            valueA?: string;
            valueB?: never;
          }
          interface VariantBProps extends BaseProps {
            variant: 'b';
            valueA?: never;
            valueB: string;
          }
          type Props = VariantAProps | VariantBProps;
          export const Component: React.FC<Props> = (props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          variant: {
            required: false,
            type: {
              name: 'enum',
              value: [{ value: '"a"' }, { value: '"b"' }],
            },
          },
        },
      });
    });
  });

  describe('utility types', () => {
    it('extracts Pick<>', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface FullProps { id: string; label: string; disabled: boolean; hidden: boolean }
          type ButtonProps = Pick<FullProps, 'id' | 'label'>;
          export const Button = (props: ButtonProps) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { id: { type: { name: 'string' } }, label: { type: { name: 'string' } } },
      });
    });

    it('extracts Omit<>', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface FullProps { id: string; label: string; internal: boolean }
          type ButtonProps = Omit<FullProps, 'internal'>;
          export const Button = (props: ButtonProps) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { id: { type: { name: 'string' } }, label: { type: { name: 'string' } } },
      });
    });

    it('extracts Partial<> as all optional', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface FullProps { label: string; count: number }
          export const Button = (props: Partial<FullProps>) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { label: { required: false }, count: { required: false } },
      });
    });

    it('extracts Required<> as all required', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface OptionalProps { label?: string; count?: number }
          export const Button = (props: Required<OptionalProps>) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { label: { required: true }, count: { required: true } },
      });
    });

    it('extracts Readonly<>', async () => {
      const entry = await extract(
        'Display',
        dedent`
          import React from 'react';
          interface Props { value: string; count: number }
          export const Display = (props: Readonly<Props>) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { value: { required: true }, count: { required: true } },
      });
    });

    it('extracts complex Pick & Omit & intersection', async () => {
      const entry = await extract(
        'Comp',
        dedent`
          import React from 'react';
          interface Full { a: string; b: number; c: boolean; d: string }
          type Props = Pick<Full, 'a' | 'b' | 'c'> & Omit<{ extra: string; d: number }, 'd'>;
          export const Comp = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { a: {}, b: {}, c: {}, extra: {} },
      });
      expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('d');
    });

    it('extracts mapped type', async () => {
      const entry = await extract(
        'Comp',
        dedent`
          import React from 'react';
          type Flags<T extends string> = { [K in T]: boolean };
          type Props = Flags<'a' | 'b'>;
          export const Comp = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { a: { type: { name: 'boolean' } }, b: { type: { name: 'boolean' } } },
      });
    });

    it('extracts conditional type', async () => {
      const entry = await extract(
        'Comp',
        dedent`
          import React from 'react';
          type IsString<T> = T extends string ? true : false;
          interface Props { check: IsString<'hello'>; other: IsString<42> }
          export const Comp = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { check: { type: { name: 'true' } }, other: { type: { name: 'false' } } },
      });
    });

    it('extracts type alias wrapping interface', async () => {
      const entry = await extract(
        'Comp',
        dedent`
          import React from 'react';
          interface BaseProps { label: string; count: number }
          type Props = BaseProps;
          export const Comp = (props: Props) => <div />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { label: { required: true }, count: { required: true } },
      });
    });
  });

  describe('forwardRef', () => {
    it('extracts props', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Props { label: string; variant?: 'a' | 'b' }
          export const Button = React.forwardRef<HTMLButtonElement, Props>((props, ref) => (
            <button ref={ref} />
          ));
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          label: { type: { name: 'string' }, required: true },
          variant: { type: { name: 'enum', value: [{ value: '"a"' }, { value: '"b"' }] } },
        },
      });
    });

    it('includes ref and key props', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Props { label: string }
          export const Button = React.forwardRef<HTMLButtonElement, Props>((props, ref) => (
            <button ref={ref} />
          ));
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          ref: { parent: { name: 'RefAttributes' } },
          key: { parent: { name: 'Attributes' } },
        },
      });
    });
  });

  describe('bulk source filtering', () => {
    it('filters HTML attributes exceeding >30 props threshold', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
            variant: 'primary' | 'secondary';
            label: string;
          }
          export const Button = (props: ButtonProps) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { variant: { required: true }, label: { required: true } },
      });
      expect(entry.component?.reactComponentMeta?.hiddenProps?.map(({ name }) => name)).toEqual([
        'React.ButtonHTMLAttributes<HTMLButtonElement>',
      ]);
      expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('onClick');
      expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('className');
    });

    it('filters a prop another declaration file adds to React HTML attributes', async () => {
      // Next.js ships `@vercel/og` types that augment HTMLAttributes with a Tailwind `tw` prop.
      const entry = await extractFromStory(
        {
          'augmented/og.d.ts': dedent`
            import 'react';
            declare module 'react' {
              interface HTMLAttributes<T> {
                /** Specify styles using Tailwind CSS classes. */
                tw?: string;
              }
            }
          `,
          'augmented/Button.tsx': dedent`
            /// <reference path="./og.d.ts" />
            import React from 'react';
            interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
              label: string;
            }
            export const Button = (props: ButtonProps) => <button />;
          `,
          'augmented/Button.stories.tsx': dedent`
            import { Button } from './Button';
            export default { component: Button };
            export const Primary = {};
          `,
        },
        'augmented/Button.stories.tsx'
      );

      expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toEqual(['label']);
    });

    it('counts two interfaces with the same name in different packages separately', async () => {
      // Ant Design's `TableProps` extends the `TableProps` of the `@rc-component/table` it wraps.
      const props = (prefix: string, count: number) =>
        Array.from({ length: count }, (_, index) => `${prefix}${index}?: string;`).join(' ');
      const entry = await extractFromStory(
        {
          'node_modules/wrapped-table/index.d.ts': `export interface TableProps { ${props('wrapped', 20)} }`,
          'node_modules/ui-library/index.d.ts': dedent`
            import type { TableProps as WrappedTableProps } from 'wrapped-table';
            export interface TableProps extends WrappedTableProps { ${props('own', 20)} }
          `,
          'sameName/Table.tsx': dedent`
            import type { TableProps } from 'ui-library';
            export const Table = (props: TableProps) => <table />;
          `,
          'sameName/Table.stories.tsx': dedent`
            import { Table } from './Table';
            export default { component: Table };
            export const Primary = {};
          `,
        },
        'sameName/Table.stories.tsx'
      );

      expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toHaveLength(40);
    });

    const members = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => `${prefix}${index}?: string;`).join(' ');

    const hugeKeys = Array.from({ length: 10 }, (_, index) => `'huge${index}'`).join(' | ');

    it.each([
      ['nothing when no props are hidden', 'Small', []],
      ['the type the component takes', 'Large', ['index: Large 32']],
      [
        'only the props the component takes',
        "Omit<Large, 'large0'>",
        ['index: Omit<Large, "large0"> 31'],
      ],
      [
        'every type the component takes, in that order',
        'Tiny & Small & Large',
        ['index: Tiny 2', 'index: Small 2', 'index: Large 32'],
      ],
      ['the file of each type', 'Other & Large', ['other: Other 31', 'index: Large 32']],
      // Ant Design's \`ModalProps\` redeclares props of the \`Omit<DialogProps, ...>\` it extends.
      ['a type that redeclares props of its mapped base', 'Redeclared', ['index: Redeclared 32']],
      [
        'the declaring type when TypeScript prints a type too long to read',
        `Omit<Huge, ${hugeKeys}>`,
        ['index: Huge 50'],
      ],
    ])('records of hidden props %s', async (_, propsType, expected) => {
      const entry = await extractFromStory(
        {
          'node_modules/hidden-library/index.d.ts': dedent`
            export interface Tiny { ${members('tiny', 2)} }
            export interface Small { ${members('small', 2)} }
            export interface Large { ${members('large', 32)} }
            export interface Huge { ${members('huge', 60)} }
            interface Dialog { large0?: string; large1?: string; extra?: string }
            export interface Redeclared extends Omit<Dialog, 'extra'> { ${members('large', 32)} }
            export type { Other } from './other';
          `,
          'node_modules/hidden-library/other.d.ts': `export interface Other { ${members('other', 31)} }`,
          'hidden/Component.tsx': dedent`
            import type { Huge, Large, Other, Redeclared, Small, Tiny } from 'hidden-library';
            export const Component = (props: ${propsType} & { own?: string }) => <div />;
          `,
          'hidden/Component.stories.tsx': dedent`
            import { Component } from './Component';
            export default { component: Component };
            export const Primary = {};
          `,
        },
        'hidden/Component.stories.tsx'
      );
      const meta = entry.component?.reactComponentMeta;
      const hidden = (meta?.hiddenProps ?? []).map(
        ({ name, fileName, count }) =>
          `${fileName.split('/').at(-1)?.replace('.d.ts', '')}: ${name} ${count}`
      );

      expect(hidden).toEqual(expected);
      expect(Object.keys(meta?.props ?? {})).toEqual(
        expected.length > 0 ? ['own'] : ['small0', 'small1', 'own']
      );
    });

    const names = Array.from({ length: 31 }, (_, i) => `prop${i}`);
    const fields = names.map((name) => `${name}?: string;`).join(' ');

    it.each([
      ['keeps props declared in another file of the same package', 'Named', names],
      ['keeps inline library props', 'Inline', names],
      ['filters props inherited from another package', 'Extended', ['own']],
      ['keeps inline props redeclared in an intersection', 'Mixed', ['shared']],
      ['keeps props redeclared by a small interface', 'Narrowed', ['shared']],
      ['keeps props redeclared before a large interface', 'Reversed', ['shared']],
      ['keeps props declared by a later union variant', 'Variant', ['shared']],
      ['keeps direct props of a compound component typed as React.FC', 'Group.Root', names],
      ['filters library props inherited by a local wrapper', 'Wrapper', ['own']],
      ['keeps the complete external props interface used directly', 'Direct', names],
      ['keeps a directly used external type alias', 'Aliased', names],
    ])('%s', async (_, component, expected) => {
      const entry = await extractFromStory(
        {
          'node_modules/@fancy/base/index.d.ts': `export interface BaseProps { ${fields} shared?: string; }`,
          'node_modules/@fancy/ui/package.json': JSON.stringify({ name: '@fancy/ui' }),
          'node_modules/@fancy/ui/index.js': '',
          'node_modules/@fancy/ui/index.d.ts': dedent`
            import type { BaseProps } from '@fancy/base';
            import type { NamedProps } from './named';
            export type { NamedProps };
            export type Alias = { ${fields} };
            export declare const Named: (props: NamedProps) => null;
            export declare const Inline: (props: { ${fields} }) => null;
            export declare const Extended: (props: BaseProps & { own?: string }) => null;
            interface Own { shared?: 'primary' }
            export declare const Narrowed: (props: BaseProps & Own) => null;
            export declare const Reversed: (props: Own & BaseProps) => null;
            export declare const Mixed: (props: BaseProps & { shared?: 'primary' }) => null;
            export declare const Variant: (props: BaseProps | { shared?: 'primary' }) => null;
            interface RootProps extends React.HTMLAttributes<HTMLDivElement> { ${fields} }
            export declare const Group: { Root: React.FC<RootProps> };
          `,
          'node_modules/@fancy/ui/named.d.ts': `export interface NamedProps { ${fields} }`,
          'ownPackage/Wrapper.tsx': dedent`
            import type { NamedProps, Alias } from '@fancy/ui';
            export const Direct = (props: NamedProps) => <div />;
            export const Aliased = (props: Alias) => <div />;
            export const Wrapper = (props: NamedProps & { own?: string }) => <div />;
          `,
          'ownPackage/Component.stories.tsx': dedent`
            import { Named, Inline, Extended, Mixed, Narrowed, Reversed, Variant, Group } from '@fancy/ui';
            import { Wrapper, Direct, Aliased } from './Wrapper';
            export default { component: ${component} };
            export const Primary = {};
          `,
        },
        'ownPackage/Component.stories.tsx'
      );

      expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toEqual(expected);
    });

    it.each([
      ['an interface', 'interface Props extends Large { own?: string }', ['index: Large 32']],
      [
        'an alias, as it is written',
        "type Props = Omit<Large, 'large0'> & { own?: string };",
        ["index: Omit<Large, 'large0'> 31"],
      ],
      [
        'a type of the project that extends them',
        'interface Base extends Large {}\ninterface Props extends Base { own?: string }',
        ['index: Large 32'],
      ],
      [
        'a long alias, on one line and without its comments',
        `type Props = Omit<\n  Huge, // The base.\n  ${hugeKeys}\n> & { own?: string };`,
        [`index: Omit<Huge, ${hugeKeys}> 50`],
      ],
      [
        'a local alias, as what it stands for',
        "type Native = Omit<Large, 'large0'>;\ninterface Props extends Native { own?: string }",
        ["index: Omit<Large, 'large0'> 31"],
      ],
    ])('names the library types of %s', async (_, declaration, expected) => {
      const entry = await extractFromStory(
        {
          'node_modules/written-library/index.d.ts': dedent`
            export interface Large { ${members('large', 32)} }
            export interface Huge { ${members('huge', 60)} }
          `,
          'written/Component.tsx': dedent`
            import type { Huge, Large } from 'written-library';
            ${declaration}
            export const Component = (props: Props) => <div />;
          `,
          'written/Component.stories.tsx': dedent`
            import { Component } from './Component';
            export default { component: Component };
            export const Primary = {};
          `,
        },
        'written/Component.stories.tsx'
      );
      const meta = entry.component?.reactComponentMeta;

      expect(
        meta?.hiddenProps?.map(
          ({ name, fileName, count }) =>
            `${fileName.split('/').at(-1)?.replace('.d.ts', '')}: ${name} ${count}`
        )
      ).toEqual(expected);
      expect(Object.keys(meta?.props ?? {})).toEqual(['own']);
    });

    it('summarizes a large base from the same package as the component', async () => {
      const entry = await extractFromStory(
        {
          'node_modules/design-system/package.json': JSON.stringify({ name: 'design-system' }),
          'node_modules/design-system/index.js': '',
          'node_modules/design-system/index.d.ts': dedent`
          interface SystemProperties { ${members('style', 700)} }
          interface BoxProps extends SystemProperties { variant: string }
          export declare function Box(props: BoxProps): null;
        `,
          'box/Box.stories.tsx': dedent`
          import { Box } from 'design-system';
          export default {component: Box};
          export const Basic = {};
        `,
        },
        'box/Box.stories.tsx'
      );
      const meta = entry.component?.reactComponentMeta;
      expect(Object.keys(meta?.props ?? {})).toEqual(['variant']);
      expect(meta?.hiddenProps).toMatchObject([{ name: 'SystemProperties', count: 700 }]);
    });

    it('lists direct button attributes and summarizes inherited HTML attributes', async () => {
      const entry = await extract(
        'Button',
        dedent`
        import React from 'react';
        export const Button = (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button />;
      `
      );
      const meta = entry.component?.reactComponentMeta;
      expect(meta?.props).toHaveProperty('disabled');
      expect(meta?.props).not.toHaveProperty('onClick');
      expect(meta?.hiddenProps).toMatchObject([{ name: 'HTMLAttributes<T>' }]);
    });

    it('keeps HTML attributes when Pick narrows below threshold', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          type ButtonProps = Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'type'> & {
            label: string;
          };
          export const Button = (props: ButtonProps) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          disabled: { required: false },
          type: { required: false },
          label: { required: true },
        },
      });
    });

    it('keeps the HTML attributes a Pick selects next to a whole attribute interface', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          type ButtonProps = React.HTMLAttributes<HTMLDivElement> &
            Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'type'> & {
              label: string;
            };
          export const Button = (props: ButtonProps) => <button />;
        `
      );
      const meta = entry.component?.reactComponentMeta;

      expect(Object.keys(meta?.props ?? {}).toSorted()).toEqual(['disabled', 'label', 'type']);
      expect(meta?.hiddenProps?.map(({ name }) => name)).toEqual([
        'React.HTMLAttributes<HTMLDivElement>',
      ]);
    });

    it('keeps the HTML attributes a generic props interface selects with a Pick', async () => {
      const entry = await extract(
        'Select',
        dedent`
          import React from 'react';
          interface SelectProps<T>
            extends Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'type'>,
              React.HTMLAttributes<HTMLDivElement> {
            value: T;
          }
          export const Select = <T,>(props: SelectProps<T>) => <button />;
        `
      );
      const meta = entry.component?.reactComponentMeta;

      expect(Object.keys(meta?.props ?? {}).toSorted()).toEqual(['disabled', 'type', 'value']);
      expect(meta?.hiddenProps?.map(({ name }) => name)).toEqual([
        'React.HTMLAttributes<HTMLDivElement>',
      ]);
    });
  });

  describe('without meta.component (JSX path)', () => {
    it('extracts props via named import', async () => {
      const entry = await extractFromStory(
        {
          'jsx/Button.stories.tsx': dedent`
            import { Button } from './Button';
            export default {};
            export const Primary = () => <Button label="Click" />;
          `,
          'jsx/Button.tsx': dedent`
            import React from 'react';
            interface ButtonProps {
              /** The label */
              label: string;
              variant?: 'primary' | 'secondary';
            }
            export const Button = (props: ButtonProps) => <button />;
          `,
        },
        'jsx/Button.stories.tsx'
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        displayName: 'Button',
        props: {
          label: { description: 'The label', type: { name: 'string' }, required: true },
          variant: {
            type: { name: 'enum', value: [{ value: '"primary"' }, { value: '"secondary"' }] },
            required: false,
          },
        },
      });
    });

    it('extracts props via default import', async () => {
      const entry = await extractFromStory(
        {
          'jsx/Widget.stories.tsx': dedent`
            import Widget from './Widget';
            export default {};
            export const Default = () => <Widget title="Hello" />;
          `,
          'jsx/Widget.tsx': dedent`
            import React from 'react';
            interface Props { title: string; active?: boolean }
            const Widget = (props: Props) => <div />;
            export default Widget;
          `,
        },
        'jsx/Widget.stories.tsx'
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        displayName: 'Widget',
        props: { title: { required: true }, active: { required: false } },
      });
    });

    it('extracts props via { default as X } import', async () => {
      const entry = await extractFromStory(
        {
          'jsx/Panel.stories.tsx': dedent`
            import { default as Panel } from './Panel';
            export default {};
            export const Open = () => <Panel title="Details" open />;
          `,
          'jsx/Panel.tsx': dedent`
            import React from 'react';
            interface Props { title: string; open?: boolean }
            export default (props: Props) => <div />;
          `,
        },
        'jsx/Panel.stories.tsx'
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { title: { required: true }, open: { required: false } },
      });
    });

    it('extracts props via namespace import', async () => {
      const entry = await extractFromStory(
        {
          'jsx/ns/Accordion.stories.tsx': dedent`
            import * as Accordion from './Accordion';
            export default {};
            export const Basic = () => <Accordion.Root multiple />;
          `,
          'jsx/ns/Accordion.tsx': dedent`
            import React from 'react';
            interface RootProps { multiple?: boolean; defaultValue?: string }
            export const Root = (props: RootProps) => <div />;
          `,
        },
        'jsx/ns/Accordion.stories.tsx'
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: { multiple: { required: false }, defaultValue: { type: { name: 'string' } } },
      });
    });

    it('extracts satisfies expression component', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Props { label: string; size?: 'sm' | 'md' }
          export const Button = ((props: Props) => <button />) satisfies React.FC<Props>;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          label: { required: true },
          size: {
            type: {
              name: 'enum',
              value: expect.arrayContaining([{ value: '"sm"' }, { value: '"md"' }]),
            },
          },
        },
      });
    });
  });

  describe('JSDoc', () => {
    it('extracts prop-level descriptions', async () => {
      const entry = await extract(
        'Button',
        dedent`
          import React from 'react';
          interface Props {
            /** The button label text */
            label: string;
            /** Whether the button is in primary style */
            primary?: boolean;
          }
          export const Button = (props: Props) => <button />;
        `
      );

      expect(entry.component?.reactComponentMeta).toMatchObject({
        props: {
          label: { description: 'The button label text' },
          primary: { description: 'Whether the button is in primary style' },
        },
      });
    });
  });
});
