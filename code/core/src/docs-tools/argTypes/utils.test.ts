import { describe, expect, it } from 'vitest';

import { createSummaryValue, joinEnumMembers } from './utils.ts';

describe('createSummaryValue', () => {
  it('creates an object with just summary if detail is not passed', () => {
    const summary = 'boolean';
    expect(createSummaryValue(summary)).toEqual({ summary });
  });

  it('creates an object with summary & detail if passed', () => {
    const summary = 'MyType';
    const detail = 'boolean | string';
    expect(createSummaryValue(summary, detail)).toEqual({ summary, detail });
  });

  it('creates an object with just summary if details are equal', () => {
    const summary = 'boolean';
    const detail = 'boolean';
    expect(createSummaryValue(summary, detail)).toEqual({ summary });
  });
});

describe('joinEnumMembers', () => {
  it.each([
    { input: ['"sm"', '"md"', 'null'], expected: '"sm" | "md" | null' },
    { input: ['true', 'false', 'null'], expected: 'boolean | null' },
    { input: ['null', 'false', 'true'], expected: 'boolean | null' },
    { input: ['true', 'false'], expected: 'boolean' },
    { input: ['true', 'null'], expected: 'true | null' },
  ])('joins $input as $expected', ({ input, expected }) => {
    expect(joinEnumMembers(input)).toBe(expected);
  });
});
