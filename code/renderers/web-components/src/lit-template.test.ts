import { describe, expect, it } from 'vitest';

import { litExpression, litTemplate } from './lit-template.ts';

describe('litTemplate', () => {
  it.each([
    {
      name: 'markup',
      input: '<x-el label="Go"></x-el>',
      expected: 'html`<x-el label="Go"></x-el>`',
    },
    {
      name: 'template literal syntax in text',
      input: '<x-el label="a `b` ${c} \\d"></x-el>',
      expected: 'html`<x-el label="a \\`b\\` \\${c} \\\\d"></x-el>`',
    },
    {
      name: 'expressions, left as code',
      input: `<x-el .items=${litExpression("['`a`']")}>${litExpression('html`<b>${x}</b>`')}</x-el>`,
      expected: "html`<x-el .items=${['`a`']}>${html`<b>${x}</b>`}</x-el>`",
    },
  ])('$name', ({ input, expected }) => {
    expect(litTemplate(input)).toBe(expected);
  });
});
