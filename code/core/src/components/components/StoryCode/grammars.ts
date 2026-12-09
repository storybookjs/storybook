import type { StreamParser } from '@codemirror/streamparser';
import type { Parser } from '@lezer/common';

import type { Piece } from './highlight.ts';

export type Highlight = (code: string) => Piece[][];

const lezer = async (parser: Promise<Parser>): Promise<Highlight> => {
  const [{ highlightLines }, loaded] = await Promise.all([import('./highlight.ts'), parser]);
  return (code) => highlightLines(loaded, code);
};

const mode = async <State>(parser: Promise<StreamParser<State>>): Promise<Highlight> => {
  const [{ modeLines }, loaded] = await Promise.all([import('./legacy-mode.ts'), parser]);
  return (code) => modeLines(loaded, code);
};

// Each grammar: the languages it reads, by the names code is given with, and how it tells the kinds
// of their code apart. Code in another language is plain text.
const GRAMMARS = {
  jsx: {
    languages: ['js', 'jsx', 'ts', 'tsx', 'javascript', 'typescript', 'jsextra'],
    highlight: () =>
      lezer(import('@lezer/javascript').then((m) => m.parser.configure({ dialect: 'jsx ts' }))),
  },
  html: {
    languages: ['html', 'markup', 'xml', 'svg', 'vue', 'svelte'],
    highlight: () => lezer(import('./html-grammar.ts').then((m) => m.parser)),
  },
  json: {
    languages: ['json'],
    highlight: () => lezer(import('@lezer/json').then((m) => m.parser)),
  },
  css: { languages: ['css'], highlight: () => lezer(import('@lezer/css').then((m) => m.parser)) },
  scss: {
    languages: ['scss'],
    highlight: () => lezer(import('@lezer/sass').then((m) => m.parser)),
  },
  markdown: {
    languages: ['md', 'markdown', 'mdx'],
    highlight: () => lezer(import('@lezer/markdown').then((m) => m.parser)),
  },
  yaml: {
    languages: ['yml', 'yaml'],
    highlight: () => mode(import('@codemirror/legacy-modes/mode/yaml').then((m) => m.yaml)),
  },
  shell: {
    languages: ['bash', 'sh', 'shell', 'zsh'],
    highlight: () => mode(import('@codemirror/legacy-modes/mode/shell').then((m) => m.shell)),
  },
} satisfies Record<string, { languages: string[]; highlight: () => Promise<Highlight> }>;
export type Grammar = keyof typeof GRAMMARS;
// Code is typed in as JSX or HTML, as a story's code is written.
export type TypedGrammar = 'jsx' | 'html';

const grammarByLanguage = new Map(
  Object.entries(GRAMMARS).flatMap(([grammar, { languages }]) =>
    languages.map((language) => [language, grammar as Grammar] as const)
  )
);
export const grammarOf = (language: string | undefined): Grammar | undefined =>
  language === undefined ? 'jsx' : grammarByLanguage.get(language.toLowerCase());
export const typedIn = (grammar: Grammar | undefined): grammar is TypedGrammar =>
  grammar === 'jsx' || grammar === 'html';

// What is loaded once for a key, and is there to read from then on. A load that failed is tried
// again by the next one that asks.
function loader<Key, Value>(load: (key: Key) => Promise<Value>) {
  const loading = new Map<Key, Promise<Value>>();
  const loaded = new Map<Key, Value>();
  return {
    get: (key: Key) => loaded.get(key),
    load: (key: Key) => {
      let started = loading.get(key);
      if (!started) {
        started = load(key).then((value) => (loaded.set(key, value), value));
        loading.set(key, started);
        started.catch(() => loading.delete(key));
      }
      return started;
    },
  };
}

// What tells the kinds of a grammar's code apart: a small part of the editor.
export const highlights = loader((grammar: Grammar) => GRAMMARS[grammar].highlight());

// The editor, with all that typing in a grammar needs, so its first key acts as every later one.
// The component that draws it comes with it: a page nobody types on loads neither.
export const editors = loader(async (grammar: TypedGrammar) => {
  const [editor, { Editor }] = await Promise.all([
    import('./code-mirror.ts'),
    import('./Editor.tsx'),
  ]);
  return { ...editor, Editor, prepared: await editor.prepare(grammar) };
});
