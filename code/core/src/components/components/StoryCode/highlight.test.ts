import { parser as javascript } from '@lezer/javascript';
import { describe, expect, it } from 'vitest';

import { highlightLines } from './highlight.ts';
import { parser as html } from './html-grammar.ts';

const kinds = (lines: ReturnType<typeof highlightLines>) =>
  lines.map((line) =>
    line.filter((piece) => piece.kind).map((piece) => `${piece.kind}: ${piece.text}`)
  );

describe('highlightLines', () => {
  it('tells the kinds of JSX apart, and gives every line all of its text', () => {
    const code = `() => {\n  const [on, setOn] = useState(false);\n  return <button disabled>{1}</button>;\n}`;
    const lines = highlightLines(javascript.configure({ dialect: 'jsx ts' }), code);

    expect(lines.map((line) => line.map((piece) => piece.text).join(''))).toEqual(code.split('\n'));
    expect(kinds(lines)).toEqual([
      [],
      ['sb-code-keyword: const', 'sb-code-definition: useState', 'sb-code-static: false'],
      [
        'sb-code-keyword: return',
        'sb-code-tag: button',
        'sb-code-property: disabled',
        'sb-code-static: 1',
        'sb-code-tag: button',
      ],
      [],
    ]);
  });

  it('reads a tag that closes itself, and the script and style of HTML', () => {
    const code = `<MyButton :label="label" />\n<style>a { color: red }</style>\n<script lang="ts">const a: number = 1;</script>`;

    expect(kinds(highlightLines(html, code))).toEqual([
      ['sb-code-definition: MyButton', 'sb-code-property: :label', 'sb-code-string: "label"'],
      [
        'sb-code-definition: style',
        'sb-code-definition: a',
        'sb-code-property: color',
        'sb-code-static: red',
        'sb-code-definition: style',
      ],
      [
        'sb-code-definition: script',
        'sb-code-property: lang',
        'sb-code-string: "ts"',
        'sb-code-keyword: const',
        'sb-code-static: 1',
        'sb-code-definition: script',
      ],
    ]);
  });
});
