import { describe, expect, it } from 'vitest';

import { codeLanguage } from 'storybook/internal/code-element';

import { codeDialect } from './code-dialect.ts';

const html = await codeLanguage(codeDialect);

// `|` marks the place in the html that is read or written.
const element = (code: string) => html.elementAt(code.replace('|', ''), code.indexOf('|'));
const set = (code: string, prop: string, value: unknown) =>
  html.withProp(code.replace('|', ''), code.indexOf('|'), prop, value);

describe('the element at a place', () => {
  it('is the innermost one the place is in, with the text its attributes hold', () => {
    const code = `<form aria-label="Sign in">
  <button type="submit" disabled data-count="2">
    Sign| in
  </button>
  <input name="email" required>
</form>`;
    expect(element(code)).toEqual({
      name: 'button',
      at: code.indexOf('<button'),
      props: {
        type: { value: 'submit' },
        disabled: { value: true },
        'data-count': { value: '2' },
        children: { value: 'Sign in' },
      },
    });
    expect(html.firstElement(code.replace('|', ''), 'input')?.props).toEqual({
      name: { value: 'email' },
      required: { value: true },
    });
  });
});

describe('the html with an attribute written', () => {
  it('writes an attribute as html holds it: the name alone, or text between quotes', () => {
    expect(set('<button|>Go</button>', 'type', 'submit')).toBe('<button type="submit">Go</button>');
    expect(set('<button|>Go</button>', 'disabled', true)).toBe('<button disabled>Go</button>');
    expect(set('<button|>Go</button>', 'tabindex', 3)).toBe('<button tabindex="3">Go</button>');
    expect(set('<button|>Go</button>', 'title', 'say "hi" & <wave>')).toBe(
      '<button title="say &quot;hi&quot; &amp; &lt;wave>">Go</button>'
    );
  });

  it('leaves out an attribute that is false, and takes out one the tag has', () => {
    expect(set('<button| disabled type="submit">Go</button>', 'disabled', false)).toBe(
      '<button type="submit">Go</button>'
    );
    expect(set('<input| disabled name="email">', 'name', undefined)).toBe('<input disabled>');
  });

  it('writes text between the tags', () => {
    expect(set('<button|>\n  Go\n</button>', 'children', 'a < b & c')).toBe(
      '<button>\n  a &lt; b &amp; c\n</button>'
    );
    expect(set('<button|><b>Go</b></button>', 'children', 'x')).toBeUndefined();
  });

  it('writes nothing for a value html has no text for', () => {
    expect(set('<button|>Go</button>', 'onclick', () => {})).toBeUndefined();
    expect(set('<button|>Go</button>', 'data-items', ['a'])).toBeUndefined();
  });

  it.each(['sm', 'say "hi"', `both " and ' & <more>`, true])(
    'reads %j back as it was written',
    (value) => {
      const code = set('<button|></button>', 'prop', value)!;
      expect(html.elementAt(code, 0)?.props.prop).toEqual({ value });
    }
  );

  it.each(['Save', 'a < b & c'])('reads the children %j back', (value) => {
    const code = set('<button|></button>', 'children', value)!;
    expect(html.elementAt(code, 0)?.props.children).toEqual({ value });
  });
});
