import { expect, it } from 'vitest';

import type { Type } from '../svelte2tsx/generate-docgen.ts';
import { createServerArgTypes } from './create-server-arg-types.ts';

const literal = (value: string | number): Type => ({
  type: 'literal',
  value,
  text: JSON.stringify(value),
});

it.each([
  {
    name: 'string literals',
    input: { type: 'union', types: [literal('sm'), literal('md')] },
    expected: { type: 'enum', options: ['sm', 'md'], control: undefined, summary: '"sm" | "md"' },
  },
  {
    name: 'string literals and null',
    input: { type: 'union', types: [literal('sm'), literal('md'), { type: 'null' }] },
    expected: {
      type: 'enum',
      options: ['sm', 'md', null],
      control: undefined,
      summary: '"sm" | "md" | null',
    },
  },
  {
    name: 'a single string literal and null',
    input: { type: 'union', types: [literal('sm'), { type: 'null' }] },
    expected: { type: 'enum', options: ['sm', null], control: undefined, summary: '"sm" | null' },
  },
  {
    name: 'number literals, null and undefined',
    input: {
      type: 'union',
      types: [{ type: 'undefined' }, { type: 'null' }, literal(1), literal(2)],
    },
    expected: {
      type: 'enum',
      options: [1, 2, null],
      control: undefined,
      summary: 'undefined | 1 | 2 | null',
    },
  },
  {
    name: 'a boolean',
    input: { type: 'boolean' },
    expected: {
      type: 'boolean',
      options: undefined,
      control: { type: 'boolean' },
      summary: 'boolean',
    },
  },
  {
    name: 'a boolean and null',
    input: { type: 'union', types: [{ type: 'boolean' }, { type: 'null' }] },
    expected: {
      type: 'enum',
      options: [true, false, null],
      control: undefined,
      summary: 'boolean | null',
    },
  },
  {
    name: 'a single boolean literal and null',
    input: {
      type: 'union',
      types: [{ type: 'literal', value: true, text: 'true' }, { type: 'null' }],
    },
    expected: {
      type: 'literal',
      options: undefined,
      control: { type: 'object' },
      summary: 'true | null',
    },
  },
  {
    name: 'a string and null',
    input: { type: 'union', types: [{ type: 'string' }, { type: 'null' }] },
    expected: {
      type: 'string',
      options: undefined,
      control: { type: 'text' },
      summary: 'string | null',
    },
  },
] satisfies { name: string; input: Type; expected: unknown }[])(
  'gives $name its control',
  ({ input, expected }) => {
    const { size } = createServerArgTypes({ props: [{ name: 'size', type: input }] });

    expect({
      type: size.type?.name,
      options: size.options,
      control: size.control,
      summary: size.table?.type?.summary,
    }).toEqual(expected);
  }
);
