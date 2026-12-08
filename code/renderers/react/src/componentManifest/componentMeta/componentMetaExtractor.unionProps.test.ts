import { describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import { extract } from './componentMetaExtractor.test-helpers.ts';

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

  it('extracts nullable literal unions and nullable booleans across optional and required props', async () => {
    const entry = await extract(
      'Badge',
      dedent`
        import React from 'react';
        enum Status { Active = 'active', Inactive = 'inactive' }
        interface Props {
          size?: 'sm' | 'md' | 'lg' | null;
          tone: 'neutral' | 'info' | null;
          columns?: 1 | 2 | 3 | null;
          status?: Status | null;
          active?: boolean | null;
          onlyNull?: null;
          mixed?: string | number | null;
        }
        export const Badge = (props: Props) => <span />;
      `
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        size: {
          required: false,
          type: {
            name: 'enum',
            raw: '"sm" | "md" | "lg"',
            value: [{ value: '"sm"' }, { value: '"md"' }, { value: '"lg"' }],
          },
        },
        tone: {
          required: true,
          type: {
            name: 'enum',
            raw: '"neutral" | "info"',
            value: [{ value: '"neutral"' }, { value: '"info"' }],
          },
        },
        columns: {
          required: false,
          type: {
            name: 'enum',
            raw: '1 | 2 | 3',
            value: [{ value: '1' }, { value: '2' }, { value: '3' }],
          },
        },
        status: {
          required: false,
          type: {
            name: 'enum',
            value: [{ value: '"active"' }, { value: '"inactive"' }],
          },
        },
        active: {
          required: false,
          type: { name: 'boolean' },
        },
        onlyNull: {
          required: false,
          type: { name: 'null' },
        },
        mixed: {
          required: false,
          type: { name: 'string | number | null | undefined' },
        },
      },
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
