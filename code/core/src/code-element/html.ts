import { parser } from '@lezer/html';

import { createLanguage } from './reader.ts';
import type { CodeDialect, CodeLanguage } from './types.ts';

type HtmlDialect = Extract<CodeDialect, { grammar: 'html' }>;

const TEXT = ['Text', 'EntityReference', 'CharacterReference', 'InvalidEntity'];

// Where the code ends that the brace at `from` opens: after the brace that matches it, or nothing
// for code that does not end. A brace in a string or a comment is text.
function endOfCode(text: string, from: number): number | undefined {
  // What is open at a place: a `{`, or the quote of a string.
  const open: string[] = [];
  for (let at = from; at < text.length; at++) {
    const inside = open.at(-1);
    if (inside !== undefined && inside !== '{') {
      if (text[at] === '\\') {
        at++;
      } else if (text[at] === inside) {
        open.pop();
      } else if (inside === '`' && text.startsWith('${', at)) {
        open.push('{');
        at++;
      }
    } else if (text[at] === '{' || `'"\``.includes(text[at])) {
      open.push(text[at]);
    } else if (text[at] === '}') {
      open.pop();
      if (open.length === 0) {
        return at + 1;
      }
    } else if (text.startsWith('//', at) || text.startsWith('/*', at)) {
      const end = text[at + 1] === '/' ? text.indexOf('\n', at) : text.indexOf('*/', at + 2) + 1;
      if (end <= 0) {
        return undefined;
      }
      at = end;
    }
  }
  return undefined;
}

// JavaScript, with all but the text of its template literals masked: a comment, a string, a regular
// expression or other code that writes a tag is no markup, nor is a template inside a `${}`. A mask
// keeps the length and the lines of what it masks.
function templatesOf(code: string): string {
  const blank = (from: number, to: number) => code.slice(from, to).replace(/[^\n]/g, '_');
  let masked = '';
  let at = 0;
  while (at < code.length) {
    let end = at + 1;
    if (code[at] === '`') {
      while (end < code.length && code[end] !== '`') {
        end = code.startsWith('${', end)
          ? (endOfCode(code, end + 1) ?? code.length)
          : end + (code[end] === '\\' ? 2 : 1);
      }
      masked += `_${code.slice(at + 1, end)}${end < code.length ? '_' : ''}`;
      at = end + 1;
      continue;
    }
    if (code[at] === "'" || code[at] === '"') {
      while (end < code.length && code[end] !== code[at] && code[end] !== '\n') {
        end += code[end] === '\\' ? 2 : 1;
      }
      end++;
    } else if (code.startsWith('//', at)) {
      const close = code.indexOf('\n', at);
      end = close === -1 ? code.length : close;
    } else if (code.startsWith('/*', at)) {
      const close = code.indexOf('*/', at + 2);
      end = close === -1 ? code.length : close + 2;
    } else if (code[at] === '/' && /(^|[(,=:[!&|?{};])\s*$/.test(code.slice(0, at))) {
      // A regular expression, where a value starts: what it holds is no quote or comment.
      let inClass = false;
      while (end < code.length && code[end] !== '\n' && (inClass || code[end] !== '/')) {
        inClass = code[end] === '[' ? true : code[end] === ']' ? false : inClass;
        end += code[end] === '\\' ? 2 : 1;
      }
      end++;
    }
    masked += blank(at, Math.min(end, code.length));
    at = end;
  }
  return masked;
}

// The grammar of CodeMirror's `htmlLanguage`, so the reader and the editor agree about markup.
export function html(dialect: HtmlDialect): CodeLanguage {
  const markup = dialect.components ? parser.configure({ dialect: 'selfClosing' }) : parser;
  const brackets = dialect.code;
  // What opens code, or what html holds that is no markup: a comment, a script, a style.
  const opener =
    brackets &&
    new RegExp(`${brackets[0].replace(/[$({[]/g, '\\$&')}|<!--|<(script|style)\\b`, 'g');

  // Where `text` holds code: from each opening bracket to the brace that matches its first one,
  // where that ends a closing bracket. Code that does not end, as code that is being typed, runs to
  // the end of the text.
  function codeIn(text: string, offset = 0) {
    const ranges: { from: number; to: number }[] = [];
    if (!brackets || !opener) {
      return ranges;
    }
    opener.lastIndex = 0;
    for (let match = opener.exec(text); match; match = opener.exec(text)) {
      const from = match.index;
      if (match[0] === brackets[0]) {
        const end = endOfCode(text, text.indexOf('{', from));
        if (end === undefined || text.endsWith(brackets[1], end)) {
          ranges.push({ from: offset + from, to: offset + (end ?? text.length) });
        }
        opener.lastIndex = end ?? text.length;
      } else {
        const closer = match[1] ? `</${match[1]}` : '-->';
        const end = text.indexOf(closer, from);
        opener.lastIndex = end === -1 ? text.length : end + closer.length;
      }
    }
    return ranges;
  }

  // What the parser must not read as html is masked. A mask keeps the length of what it masks, so
  // every node is where it is in the code.
  function mask(source: string) {
    const code = dialect.script && !/^\s*</.test(source) ? templatesOf(source) : source;
    let at = 0;
    const parts: string[] = [];
    for (const { from, to } of codeIn(code)) {
      // A `>` or a quote in code is no markup.
      parts.push(code.slice(at, from), '_'.repeat(to - from));
      at = to;
    }
    const masked = parts.join('') + code.slice(at);
    // Html closes `<Input>` and `<Link>` itself, as it does `<input>`: a component has other names.
    return dialect.components ? masked.replace(/(<\/?)[A-Z]/g, '$1_') : masked;
  }

  return createLanguage(
    {
      parse: (code) => markup.parse(mask(code)),
      tags: ['OpenTag', 'SelfClosingTag'],
      start: ['StartTag', 'IncompleteTag'],
      names: ['TagName'],
      attribute: 'Attribute',
      end: 'EndTag',
      selfClosingEnd: 'SelfClosingEndTag',
      closeTag: 'CloseTag',
      // Html keeps the first of two attributes of a name.
      lastWins: false,
      brackets: brackets ?? ['', ''],
      held: (value, code) => {
        const text = code.slice(value.from, value.to);
        const quoted = value.name === 'AttributeValue';
        const inner = quoted ? text.slice(1, -1) : text;
        const [piece, ...more] = codeIn(inner);
        if (!piece) {
          return { text: inner };
        }
        const whole = !quoted && more.length === 0 && piece.to - piece.from === inner.length;
        return whole
          ? { expression: inner.slice(brackets![0].length, -brackets![1].length) }
          : { code: inner };
      },
      codeIn: (content, code) => {
        const from = content[0]?.from ?? 0;
        const text = code.slice(from, content.at(-1)?.to ?? 0);
        const blocks = dialect.blocks !== undefined && text.search(dialect.blocks) !== -1;
        if (blocks || !content.every(({ name }) => TEXT.includes(name))) {
          return undefined;
        }
        return codeIn(text, from);
      },
    },
    dialect
  );
}
