import { shell } from '@codemirror/legacy-modes/mode/shell';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { parser as css } from '@lezer/css';
import { parser as javascript } from '@lezer/javascript';
import { parser as json } from '@lezer/json';
import { parser as markdown } from '@lezer/markdown';
import { parser as scss } from '@lezer/sass';
import { describe, expect, it } from 'vitest';

import { highlightLines } from './highlight.ts';
import { parser as html } from './html-grammar.ts';
import { modeLines } from './legacy-mode.ts';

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

describe('the languages <Source> colours', () => {
  const text = (lines: ReturnType<typeof highlightLines>) =>
    lines.map((line) => line.map((piece) => piece.text).join(''));

  it.each([
    ['json', json, '{\n  "name": "storybook",\n  "private": true\n}'],
    ['css', css, '.button {\n  color: red; /* brand */\n}'],
    ['scss', scss, '$brand: red;\n.button { &:hover { color: $brand; } }'],
    [
      'markdown',
      markdown,
      '# Install\n\nRun `npx storybook` or read [the docs](https://storybook.js.org).',
    ],
  ])('tells the kinds of %s apart, and gives every line all of its text', (_, parser, code) => {
    const lines = highlightLines(parser, code);

    expect(text(lines)).toEqual(code.split('\n'));
    expect(kinds(lines).flat()).not.toEqual([]);
  });

  it('leaves a command substitution plain', () => {
    expect(kinds(modeLines(shell, 'cd $(pwd)'))).toEqual([['sb-code-definition: cd']]);
    expect(kinds(modeLines(shell, 'cd `pwd`'))).toEqual([['sb-code-definition: cd']]);
  });

  it('reads a shell variable after another, and a heredoc, as StreamLanguage does', () => {
    expect(kinds(modeLines(shell, 'echo "$A$B"\ncat <<EOF\nhi\nEOF'))).toEqual([
      [
        'sb-code-definition: echo',
        'sb-code-string: "',
        'sb-code-definition: $A$B',
        'sb-code-string: "',
      ],
      ['sb-code-definition: cat', 'sb-code-string: <<EOF'],
      ['sb-code-string: hi'],
      ['sb-code-string: EOF'],
    ]);
  });

  it.each([
    ['shell', shell, '# install\nnpx storybook@latest init\nexport FOO="$HOME"'],
    ['yaml', yaml, 'name: storybook\n\nlist:\n  - "a" # comment'],
  ])('tells the kinds of %s apart, as a CodeMirror 5 mode reads it', (_, mode, code) => {
    const lines = modeLines(mode, code);

    expect(text(lines)).toEqual(code.split('\n'));
    expect(kinds(lines).flat()).toEqual(
      expect.arrayContaining([expect.stringMatching(/^sb-code-comment: # /)])
    );
  });
});
