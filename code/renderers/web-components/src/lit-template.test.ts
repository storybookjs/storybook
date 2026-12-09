import { describe, expect, it } from 'vitest';

import { escapeTemplateText } from './lit-template.ts';

describe('escapeTemplateText', () => {
  it.each([
    { name: 'plain text', input: '<x-el label="Go"></x-el>', expected: '<x-el label="Go"></x-el>' },
    {
      name: 'template literal syntax',
      input: 'a `b` ${c} \\d',
      expected: 'a \\`b\\` \\${c} \\\\d',
    },
    { name: 'a dollar sign alone', input: 'Costs $5 {each}', expected: 'Costs $5 {each}' },
  ])('$name', ({ input, expected }) => {
    expect(escapeTemplateText(input)).toBe(expected);
  });
});
