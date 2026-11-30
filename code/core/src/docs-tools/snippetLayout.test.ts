import { describe, expect, it } from 'vitest';

import { printOpeningTag } from './snippetLayout.ts';

const tag = (attributes: string[], close: '>' | '/>' = '/>') => ({
  open: '<Button',
  attributes,
  close,
});

describe('printOpeningTag', () => {
  it('prints the tag on one line while it fits', () => {
    expect(printOpeningTag(tag(['label="Go"', 'primary']))).toEqual({
      text: '<Button label="Go" primary />',
      broken: false,
    });
  });

  it('puts each attribute on a line of its own once the line is too long', () => {
    const attributes = [
      'label="A label that is long enough to break"',
      'size="large"',
      'variant="primary"',
    ];
    expect(printOpeningTag(tag(attributes, '>'), { indent: '  ', before: '  x' }).text).toBe(
      '<Button\n    label="A label that is long enough to break"\n    size="large"\n    variant="primary"\n  >'
    );
  });

  it('counts what stands before and after the tag on its line', () => {
    const attributes = ['label="Go"', 'primary'];
    expect(printOpeningTag(tag(attributes), { before: ' '.repeat(50) }).broken).toBe(false);
    expect(
      printOpeningTag(tag(attributes), { before: ' '.repeat(50), after: '</Button>' }).broken
    ).toBe(true);
  });

  it('breaks a tag whose attribute spans lines', () => {
    expect(printOpeningTag(tag(['style={{\n  color: "red"\n}}'])).broken).toBe(true);
  });

  it('keeps a lone attribute on the tag line, as Prettier does, unless it spans lines', () => {
    const long = `label="${'a'.repeat(90)}"`;
    expect(printOpeningTag(tag([long])).text).toBe(`<Button ${long} />`);
    expect(printOpeningTag(tag(['style={{\n  color: "red"\n}}'])).broken).toBe(true);
  });

  it('keeps a tag with no attributes on one line', () => {
    expect(printOpeningTag(tag([]), { before: ' '.repeat(90) }).text).toBe('<Button />');
  });

  it('measures the code as the static snippet prints it', () => {
    const marked = `label="${'⟦'.repeat(100)}Go"`;
    const measure = (code: string) => code.replaceAll('⟦', '');
    expect(printOpeningTag(tag([marked, 'primary']), { measure }).broken).toBe(false);
    expect(printOpeningTag(tag([marked, 'primary'])).broken).toBe(true);
  });

  it('gives the holes that print nothing the separator of the layout', () => {
    const holes = (separator: string) => `[${JSON.stringify(separator)}]`;
    expect(printOpeningTag({ ...tag(['a']), holes }).text).toBe('<Button a[" "] />');
    expect(printOpeningTag({ ...tag(['a'.repeat(80), 'b']), holes }).text).toBe(
      `<Button\n  ${'a'.repeat(80)}\n  b["\\n  "]\n/>`
    );
  });
});
