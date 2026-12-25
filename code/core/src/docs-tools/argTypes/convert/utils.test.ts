import { describe, expect, it } from 'vitest';

import { parseLiteral } from './utils.ts';

describe('parseLiteral', () => {
  it.each([
    { input: '"sm"', expected: 'sm' },
    { input: "'sm'", expected: 'sm' },
    { input: '2', expected: 2 },
    { input: 'null', expected: null },
    { input: '"null"', expected: 'null' },
    { input: 'true', expected: true },
    { input: 'false', expected: false },
    { input: '"true"', expected: 'true' },
    { input: 'sm', expected: 'sm' },
  ])('parses $input', ({ input, expected }) => {
    expect(parseLiteral(input)).toBe(expected);
  });
});
