import type { ReactNode } from 'react';
import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';

import type { EditorView } from '@codemirror/view';
import { CheckIcon, CopyIcon } from '@storybook/icons';

import { styled } from 'storybook/theming/emotion';

import { Button } from '../Button/Button.tsx';
import { createCopyToClipboardFunction } from '../syntaxhighlighter/clipboard.ts';
import {
  CODE_BACKGROUND,
  CODE_COLOUR,
  type CodeKind,
  KIND_COLOURS,
  kindClass,
  lightDark,
} from './code-colours.ts';
import type { CodeParser, Piece } from './highlight.ts';

type Grammar = 'jsx' | 'html';

interface Editor {
  mount: (parent: HTMLElement, doc: string, label: string) => EditorView;
  replace: (view: EditorView, doc: string) => void;
}

// What has loaded of each grammar: what tells the kinds of its code apart, and its editor.
const highlights = new Map<Grammar, (code: string) => Piece[][]>();
const editors = new Map<Grammar, Editor>();

// A load that failed is tried again by the next one that asks.
const once = <Value,>(load: (grammar: Grammar) => Promise<Value>) => {
  const loads = new Map<Grammar, Promise<Value>>();
  return (grammar: Grammar) => {
    let started = loads.get(grammar);
    if (!started) {
      started = load(grammar);
      loads.set(grammar, started);
      started.catch(() => loads.delete(grammar));
    }
    return started;
  };
};

// A grammar brings its own parser, so a Storybook of JSX never loads the one of HTML. The editor
// reads code with the parser that coloured it before the editor was there.
const loadParser = once(async (grammar): Promise<CodeParser> =>
  grammar === 'jsx'
    ? (await import('@lezer/javascript')).parser.configure({ dialect: 'jsx ts' })
    : (await import('./html-grammar.ts')).parser
);

const loadHighlight = once(async (grammar) => {
  const [{ highlightLines }, parser] = await Promise.all([
    import('./highlight.ts'),
    loadParser(grammar),
  ]);
  highlights.set(grammar, (code) => highlightLines(parser, code));
});

const loadEditor = once(async (grammar) => {
  const [{ languageOf, mount, replace }, parser] = await Promise.all([
    import('./code-mirror.ts'),
    loadParser(grammar),
  ]);
  const language = languageOf(parser);
  editors.set(grammar, {
    mount: (parent, doc, label) => mount(parent, { doc, language, label }),
    replace,
  });
});

const grammarOf = (language: string | undefined): Grammar =>
  language === undefined || /^(jsx?|tsx?|javascript|typescript|jsextra)$/.test(language)
    ? 'jsx'
    : 'html';

const TOOL_SIZE = 28;
const TOOLS_INSET = 12;
const COPIED_MS = 2000;

const Wrapper = styled.div<{ tools: number }>(({ theme, tools }) => ({
  position: 'relative',
  colorScheme: theme.base,
  color: lightDark(CODE_COLOUR),
  background: lightDark(CODE_BACKGROUND),
  fontFamily: theme.typography.fonts.mono,
  fontSize: 13,
  lineHeight: '22px',
  textAlign: 'left',
  // As wide as the editor draws a tab.
  tabSize: 4,
  // The first line ends before the tools that stand over the code's corner.
  '--sb-story-code-tools': `${TOOLS_INSET * 2 + tools * TOOL_SIZE}px`,
  // One colour a kind, for the editor and for the code that stands there before it.
  ...Object.fromEntries(
    (Object.keys(KIND_COLOURS) as CodeKind[]).map((kind) => [
      `.${kindClass(kind)}`,
      { color: lightDark(KIND_COLOURS[kind]) },
    ])
  ),
}));

// The lines of the editor before it is there: a block a line, with the same room around the text.
const Lines = styled.pre({
  margin: 0,
  padding: '16px 0',
  font: 'inherit',
  color: 'inherit',
  background: 'none',
  whiteSpace: 'break-spaces',
  wordBreak: 'break-word',
  overflowWrap: 'anywhere',
  '> span': { display: 'block', padding: '0 16px', minHeight: 22 },
  '> span:first-of-type': { paddingRight: 'var(--sb-story-code-tools)' },
});

const Tools = styled.div({
  position: 'absolute',
  top: TOOLS_INSET,
  right: TOOLS_INSET,
  display: 'flex',
  borderRadius: 6,
  background: lightDark(CODE_BACKGROUND),
});

export interface StoryCodeProps {
  /**
   * How the story is drawn, shown and copied as it is given. Empty for code that is still to come:
   * its place is kept, one line tall.
   */
  code: string;
  /**
   * What the code is written in. JavaScript and TypeScript, with or without JSX, are coloured as
   * TSX, and everything else as HTML.
   */
  language?: string;
  /** What assistive technology calls the code. */
  ariaLabel?: string;
  /** Stands before the copy button in the code's corner. */
  tools?: ReactNode;
  className?: string;
}

/**
 * A story's code, in a read-only CodeMirror editor that is as tall as the code, with a button in
 * its corner that copies it. The editor of each code loads once that code comes near the viewport.
 * Until then the same text stands there, in the editor's colours as soon as its grammar has loaded,
 * so nobody waits for the editor to read it.
 */
export const StoryCode = ({
  code,
  language,
  ariaLabel = 'Story code',
  tools,
  className,
}: StoryCodeProps) => {
  const grammar = grammarOf(language);
  const [near, setNear] = useState(false);
  const highlight = highlights.get(grammar);
  const editor = near ? editors.get(grammar) : undefined;
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | undefined>(undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setNear(true);
        }
      },
      // `scrollMargin` is the same room in a panel that scrolls; a browser without it ignores it.
      { rootMargin: '600px', scrollMargin: '600px' } as IntersectionObserverInit
    );
    observer.observe(host.current!.parentElement!);
    return () => observer.disconnect();
  }, []);

  // Asked for when the code comes near, so code nobody scrolls to loads nothing of the editor.
  useEffect(() => {
    if (!near || editor) {
      return undefined;
    }
    let left = false;
    const draw = () => !left && drawAgain();
    // Without one of the two the code stays as it stands: readable.
    const stay = () => {};
    // The colours are a small part of the editor, and are there before it.
    loadHighlight(grammar).then(draw, stay);
    loadEditor(grammar).then(draw, stay);
    return () => {
      left = true;
    };
  }, [near, editor, grammar]);

  // In a layout effect, so the editor takes the place of the code that stood there in one paint.
  useLayoutEffect(() => {
    if (!editor) {
      return undefined;
    }
    const mounted = editor.mount(host.current!, code, ariaLabel);
    view.current = mounted;
    return () => {
      mounted.destroy();
      view.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the effect below follows `code`
  }, [editor, ariaLabel]);

  useLayoutEffect(() => {
    if (view.current) {
      editor?.replace(view.current, code);
    }
  }, [editor, code]);

  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const lines = useMemo(
    () =>
      editor
        ? []
        : (highlight?.(code) ?? code.split('\n').map((text): Piece[] => [{ text, kind: '' }])),
    [editor, highlight, code]
  );

  const copy = () =>
    createCopyToClipboardFunction()(code).then(
      () => setCopied(true),
      // A page that is not served securely has no clipboard to copy to.
      () => {}
    );

  return (
    <Wrapper
      className={className}
      tools={tools ? 2 : 1}
      aria-busy={code === '' || undefined}
      data-testid="story-code"
    >
      {!editor && (
        <Lines>
          {lines.map((line, index) => (
            <span key={index}>
              {line.map(({ text, kind }, piece) =>
                kind ? (
                  <span key={piece} className={kind}>
                    {text}
                  </span>
                ) : (
                  text
                )
              )}
            </span>
          ))}
        </Lines>
      )}
      <div ref={host} />
      {code !== '' && (
        <Tools role="group" aria-label="Code tools">
          {tools}
          <Button
            ariaLabel={copied ? 'Copied' : 'Copy code'}
            variant="ghost"
            size="small"
            padding="small"
            onClick={copy}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        </Tools>
      )}
    </Wrapper>
  );
};
