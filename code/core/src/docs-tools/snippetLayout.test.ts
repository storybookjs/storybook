import { describe, expect, it } from 'vitest';

import { type TagAttribute, layOutWrittenTag, printOpeningTag } from './snippetLayout.ts';

const tag = (attributes: TagAttribute[], close: '>' | '/>' = '/>') => ({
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

  it('keeps a lone attribute with a quoted value on the tag line, as Prettier does', () => {
    const long = `label="${'a'.repeat(90)}"`;
    expect(printOpeningTag(tag([long])).text).toBe(`<Button ${long} />`);
    expect(printOpeningTag(tag(['style={{\n  color: "red"\n}}'])).broken).toBe(true);
  });

  it('breaks a tag whose lone attribute is an expression too long for the line', () => {
    const long = `items={[${'"a", '.repeat(20)}]}`;
    expect(printOpeningTag(tag([long])).text).toBe(`<Button\n  ${long}\n/>`);
    expect(printOpeningTag(tag(['items={["a"]}'])).broken).toBe(false);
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

  it('gives a hole that prints nothing the separator of the layout, where it stands', () => {
    const hole = (separator: string) => `[${JSON.stringify(separator)}]`;
    expect(printOpeningTag(tag(['a', hole, 'b'])).text).toBe('<Button a[" "] b />');
    expect(printOpeningTag(tag(['a'.repeat(80), hole, 'b'])).text).toBe(
      `<Button\n  ${'a'.repeat(80)}["\\n  "]\n  b\n/>`
    );
  });

  it('counts only the attributes that print something', () => {
    const long = `label="${'a'.repeat(90)}"`;
    expect(printOpeningTag(tag([long, ''])).text).toBe(`<Button ${long}  />`);
    expect(printOpeningTag(tag(['', ''])).broken).toBe(false);
  });
});

describe('layOutWrittenTag', () => {
  const code = '<div>\n  <Button {...args} />\n</div>';
  const written = {
    start: code.indexOf('<Button'),
    nameEnd: code.indexOf(' {'),
    closeStart: code.indexOf('/>'),
    close: '/>' as const,
  };

  it('lays the attributes out at the indent of the line the tag stands on', () => {
    expect(layOutWrittenTag(code, written, ['a'.repeat(60), 'b'.repeat(20)])).toBe(
      `\n    ${'a'.repeat(60)}\n    ${'b'.repeat(20)}\n  `
    );
  });

  it('leaves a tag that fits as it is', () => {
    expect(layOutWrittenTag(code, written, ['a', 'b'])).toBeUndefined();
  });

  it('measures the line as the snippet prints it', () => {
    const attributes = ['a'.repeat(40), 'b'.repeat(20)];
    expect(layOutWrittenTag(code, written, attributes)).toBeUndefined();
    expect(
      layOutWrittenTag(code, written, attributes, { before: (line) => line + ' '.repeat(20) })
    ).toBeDefined();
  });

  it('leaves a tag the story writes over several lines as it is', () => {
    const multiline = '<Button\n  {...args}\n/>';
    expect(
      layOutWrittenTag(
        multiline,
        { start: 0, nameEnd: 7, closeStart: multiline.indexOf('/>'), close: '/>' },
        ['a'.repeat(60), 'b'.repeat(30)]
      )
    ).toBeUndefined();
  });
});
