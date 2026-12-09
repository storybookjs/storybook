import type { ReactNode } from 'react';
import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';

import type { StreamParser } from '@codemirror/streamparser';
import type { EditorView } from '@codemirror/view';
import type { Parser } from '@lezer/common';
import { CheckIcon, CopyIcon, UndoIcon } from '@storybook/icons';

import { STORY_CODE_DOES_NOT_COMPILE } from 'storybook/internal/core-events';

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
import type { CodeComponents } from './code-completion.ts';
import type { EditorParser } from './code-mirror.ts';
import { type Held, own } from './held-keys.ts';
import type { Piece } from './highlight.ts';

type Highlight = (code: string) => Piece[][];
// Code is typed in as JSX or HTML, as a story's code is written.
type TypedGrammar = 'jsx' | 'html';

// What someone did that asked for the editor: the selection they made in the code, whether the
// code still has the focus, and the keys pressed since.
interface Intent {
  anchor?: number;
  head?: number;
  focus: boolean;
  early: Held[];
  // After a tap, what holds the focus and what is typed until the editor is there.
  stand?: HTMLTextAreaElement;
}

interface Editor {
  mount: (
    parent: HTMLElement,
    doc: string,
    label: string,
    onChange: (doc: string) => void,
    onCaret: (doc: string, at: number | undefined) => void,
    components: () => CodeComponents | undefined,
    intent: Intent | undefined
  ) => EditorView;
  replace: (view: EditorView, doc: string, changed: boolean) => void;
  mistakeLine: (view: EditorView) => number | undefined;
  misnamedTagLine: (view: EditorView) => number | undefined;
}

// A load that failed is tried again by the next one that asks.
const once = <Key extends string, Value>(load: (grammar: Key) => Promise<Value>) => {
  const loads = new Map<Key, Promise<Value>>();
  return (grammar: Key) => {
    let started = loads.get(grammar);
    if (!started) {
      started = load(grammar);
      loads.set(grammar, started);
      started.catch(() => loads.delete(grammar));
    }
    return started;
  };
};

// The editor reads code with the parser that coloured it before the editor was there.
const loadParser = once(async (grammar: TypedGrammar): Promise<EditorParser> =>
  grammar === 'jsx'
    ? (await import('@lezer/javascript')).parser.configure({ dialect: 'jsx ts' })
    : (await import('./html-grammar.ts')).parser
);

const lezer = async (parser: Promise<Parser>): Promise<Highlight> => {
  const [{ highlightLines }, loaded] = await Promise.all([import('./highlight.ts'), parser]);
  return (code) => highlightLines(loaded, code);
};

const mode = async <State,>(parser: Promise<StreamParser<State>>): Promise<Highlight> => {
  const [{ modeLines }, loaded] = await Promise.all([import('./legacy-mode.ts'), parser]);
  return (code) => modeLines(loaded, code);
};

// Each grammar: the languages it reads, by the names code is given with, and how it tells the kinds
// of their code apart. A grammar is loaded only for code written in it. Code in another language is
// plain text.
const GRAMMARS = {
  jsx: {
    languages: ['js', 'jsx', 'ts', 'tsx', 'javascript', 'typescript', 'jsextra'],
    highlight: () => lezer(loadParser('jsx')),
  },
  html: {
    languages: ['html', 'markup', 'xml', 'svg', 'vue', 'svelte'],
    highlight: () => lezer(loadParser('html')),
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
type Grammar = keyof typeof GRAMMARS;

const grammarByLanguage = new Map(
  Object.entries(GRAMMARS).flatMap(([grammar, { languages }]) =>
    languages.map((language) => [language, grammar as Grammar] as const)
  )
);
const grammarOf = (language: string | undefined): Grammar | undefined =>
  language === undefined ? 'jsx' : grammarByLanguage.get(language.toLowerCase());
const typedIn = (grammar: Grammar | undefined): grammar is TypedGrammar =>
  grammar === 'jsx' || grammar === 'html';

// What has loaded of each grammar: what tells the kinds of its code apart, and its editor.
const highlights = new Map<Grammar, Highlight>();
const editors = new Map<TypedGrammar, Editor>();

const loadHighlight = once(async (grammar: Grammar) => {
  highlights.set(grammar, await GRAMMARS[grammar].highlight());
});

const loadEditor = once(async (grammar: TypedGrammar) => {
  const [{ languageOf, mount, replace, mistakeLine, misnamedTagLine }, parser] = await Promise.all([
    import('./code-mirror.ts'),
    loadParser(grammar),
  ]);
  const language = languageOf(parser);
  editors.set(grammar, {
    mount: (parent, doc, label, onChange, onCaret, components, intent) =>
      mount(parent, { doc, language, grammar, label, onChange, onCaret, components, ...intent }),
    replace,
    mistakeLine,
    misnamedTagLine,
  });
});

// The place in the code of a point in the `lines` that show it, or nothing for a point elsewhere.
function placeIn(lines: HTMLElement, node: Node | null, offset: number) {
  let line = node;
  while (line && line.parentNode !== lines) {
    line = line.parentNode;
  }
  if (!node || !line) {
    return undefined;
  }
  const before = document.createRange();
  before.setStart(lines, 0);
  before.setEnd(node, offset);
  // A range's text has no break between the line blocks: one per line above. A break of `\r\n` is
  // one place, as in the editor.
  return (
    before.toString().replace(/\r/g, '').length + Array.prototype.indexOf.call(lines.children, line)
  );
}

// The place of the caret a tap at `x` and `y` puts in the `lines`. A tap selects nothing in text that
// cannot be edited.
function tappedIn(lines: HTMLElement, x: number, y: number) {
  const position = document.caretPositionFromPoint(x, y);
  const at = position ? placeIn(lines, position.offsetNode, position.offset) : undefined;
  return { anchor: at, head: at };
}

// A phone opens its keyboard only for something editable that gets the focus during the tap, and
// the editor comes after it. This takes the focus in its place and holds what is typed until the
// editor is there. Its type is too large for the phone to zoom in.
function standIn(place: HTMLElement, label: string) {
  const stand = document.createElement('textarea');
  Object.assign(stand.style, {
    position: 'absolute',
    width: '1px',
    height: '1px',
    padding: '0',
    border: '0',
    opacity: '0',
    fontSize: '16px',
    resize: 'none',
    pointerEvents: 'none',
  });
  for (const name of ['autocapitalize', 'autocomplete', 'autocorrect']) {
    stand.setAttribute(name, 'off');
  }
  stand.spellcheck = false;
  stand.setAttribute('aria-label', label);
  place.append(stand);
  return stand;
}

// Puts the stand-in at the tap, so nothing scrolls, with the focus.
function standAt(stand: HTMLTextAreaElement, x: number, y: number) {
  const box = stand.parentElement!.getBoundingClientRect();
  Object.assign(stand.style, { left: `${x - box.left}px`, top: `${y - box.top}px` });
  stand.focus({ preventScroll: true });
  return stand;
}

function selectionIn(lines: HTMLElement) {
  const selection = document.getSelection();
  return {
    anchor: placeIn(lines, selection?.anchorNode ?? null, selection?.anchorOffset ?? 0),
    head: placeIn(lines, selection?.focusNode ?? null, selection?.focusOffset ?? 0),
  };
}

// The columns of the longest line of `code`, a tab as wide as it is drawn.
const columns = (code: string) =>
  Math.max(...code.split('\n').map((line) => line.replaceAll('\t', '    ').length));

const CODE_INSET = 16;
const TOOL_SIZE = 28;
const TOOLS_INSET = 12;
const COPIED_MS = 2000;
// Half-typed code is an error most of the time, so it is not given on before the keys are still.
const TYPING_MS = 200;

const Wrapper = styled.div<{ crowded: boolean }>(({ theme, crowded }) => ({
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
  '.cm-editor.cm-focused': { outline: 'none' },
  // Code whose first line would reach under the tools in its corner starts below them.
  '--sb-story-code-top': crowded ? `${TOOLS_INSET * 2 + TOOL_SIZE}px` : `${CODE_INSET}px`,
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
  padding: `var(--sb-story-code-top) 0 ${CODE_INSET}px`,
  font: 'inherit',
  color: 'inherit',
  background: 'none',
  // A line that does not fit scrolls, also on a page whose own style wraps a `pre`.
  whiteSpace: 'pre',
  overflowX: 'auto',
  '> span': { display: 'block', width: 'fit-content', padding: `0 ${CODE_INSET}px`, minHeight: 22 },
});

const CodeError = styled.p(({ theme }) => ({
  margin: 0,
  padding: '8px 16px',
  borderTop: `1px solid ${theme.appBorderColor}`,
  color: theme.fgColor.negative,
  fontSize: 12,
  lineHeight: '18px',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}));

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
   * How the story is drawn, shown and copied as it is given. Empty for code that is still to come,
   * unless it is typed in: its place is kept, one line tall.
   */
  code: string;
  /**
   * `code` written for a narrow place, which shows it in its place while it is not typed in, when
   * `code` does not fit there and the place is nearer this one's width. `code` is what is copied.
   */
  narrow?: string;
  /**
   * What the code is written in: JavaScript and TypeScript, with or without JSX, which it is unless
   * given, HTML, JSON, CSS, SCSS, Markdown, YAML or shell. Code in another language is plain.
   */
  language?: string;
  /** What assistive technology calls the code. */
  ariaLabel?: string;
  /** Stands before the copy button in the code's corner. */
  tools?: ReactNode;
  /** Whether the code's corner has a button that copies it. */
  copyable?: boolean;
  /**
   * Makes code in JSX or HTML something to type in, and hears what was typed once the keys are
   * still. `code` is then where the editor starts, and what it follows when `code` changes to
   * anything else than what was typed in it.
   */
  onChange?: (code: string) => void;
  /**
   * Hears the code as it stands there or as its editor holds it, from when it is there and whenever
   * it changes, with where the caret is when someone put it there: by the pointer, a key, or the
   * focus.
   */
  onCaret?: (code: string, at: number | undefined) => void;
  /** What the code can name, which the editor offers while it is typed in and with Ctrl+Space. */
  components?: CodeComponents;
  /** Puts the code back as it was before it was typed in, by a button in the code's corner. */
  onReset?: () => void;
  /**
   * Whether the story's play function runs in the frame the story is drawn in, as it does again
   * once typed code draws the story afresh, or what it opened still settles. The play function may
   * take the focus to open what the story shows, and pulling the focus away before the story has
   * settled can close it again, so the editor takes it back once this is false again.
   */
  holdsFocus?: boolean;
  /**
   * Why the code as it was typed does not draw the story. Stands under the code, with the line
   * its editor cannot read for code of more than one line that does not compile.
   */
  error?: string;
  className?: string;
}

/**
 * A story's code, as tall as it is, with a button in its corner that copies it. Code given an
 * `onChange` becomes a CodeMirror editor once someone clicks in it, types in it, or reaches it by
 * Tab, so a page nobody types on loads nothing of the editor. Until then the same text stands
 * there, in the editor's colours, and keys pressed while the editor loads wait for it.
 */
export const StoryCode = ({
  code,
  narrow,
  language,
  ariaLabel = 'Story code',
  tools,
  copyable = true,
  onChange,
  onCaret,
  components,
  onReset,
  holdsFocus = false,
  error,
  className,
}: StoryCodeProps) => {
  const grammar = grammarOf(language);
  const editable = Boolean(onChange);
  const typable = editable && typedIn(grammar);
  const [wanted, setWanted] = useState(false);
  const highlight = grammar && highlights.get(grammar);
  const editor = wanted && typable ? editors.get(grammar) : undefined;
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);
  const place = useRef<HTMLDivElement>(null);
  const shownLines = useRef<HTMLPreElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const intent = useRef<Intent>(undefined);
  const tapping = useRef(false);
  const view = useRef<EditorView | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [showsNarrow, setShowsNarrow] = useState(false);
  const shown = narrow !== undefined && showsNarrow ? narrow : code;
  // Code that is typed in can be empty, and is still there.
  const awaited = code === '' && !editable && !onReset;
  // What this editor took from `shown` or gave to `onChange` last: `shown` saying anything else is
  // news to it, from another editor of the story, a reset, or a place that changed width.
  const held = useRef(shown);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The line of an element the code it holds closes by another name than it opened with.
  const [misnamed, setMisnamed] = useState<number>();
  const latest = useRef({ onChange, onCaret, components });
  // The focus the story's play function takes into its frame is taken back once the story has
  // settled.
  const holding = useRef(holdsFocus);
  const taken = useRef(false);
  useLayoutEffect(() => {
    latest.current = { onChange, onCaret, components };
    holding.current = holdsFocus;
  });
  useEffect(() => {
    if (!holdsFocus && taken.current) {
      taken.current = false;
      if (document.activeElement?.tagName === 'IFRAME') {
        view.current?.focus();
      }
    }
  }, [holdsFocus]);

  // Which form suits the place, by the width of a character of the code as drawn: the code as it is
  // written where it fits, and else the form whose longest line is nearer the columns the place
  // has. A line a few columns too long for the place scrolls rather than the code losing half of
  // its width. Code typed in keeps
  // the form it was typed in: the place is measured only while the editor holds the code it is
  // given. And whether the first line
  // reaches under the tools, wherever the code scrolls to. A first line that is not drawn, as the
  // editor leaves out lines far from the viewport, is as wide as its characters. While the code is
  // typed in, it only ever moves down once, never back under the caret.
  const measure = useRef(() => {});
  const toolsBox = useRef<HTMLDivElement>(null);
  const charWidth = useRef(0);
  const [crowded, setCrowded] = useState(false);
  useLayoutEffect(() => {
    measure.current = () => {
      // A place that is hidden has no width to fit the code in.
      if (!place.current!.clientWidth) {
        return;
      }
      const editing = view.current;
      const range = document.createRange();
      if (editing) {
        charWidth.current = editing.defaultCharacterWidth;
      } else {
        const drawn = [...(shownLines.current?.children ?? [])].find(
          ({ textContent }) => textContent && !textContent.includes('\t')
        );
        if (drawn) {
          range.selectNodeContents(drawn);
          charWidth.current = range.getBoundingClientRect().width / drawn.textContent!.length;
        }
      }
      if ((editing?.state.doc.toString() ?? shown) === shown && charWidth.current) {
        const room = (place.current!.clientWidth - 2 * CODE_INSET) / charWidth.current;
        const wide = columns(code);
        const slim = narrow === undefined ? wide : columns(narrow);
        setShowsNarrow(slim < wide && room < wide && room < (wide + slim) / 2);
      }
      const line = editing
        ? editing.viewport.from === 0 && editing.contentDOM.querySelector('.cm-line')
        : shownLines.current?.firstElementChild;
      if (line) {
        range.selectNodeContents(line);
      }
      const reach = line
        ? range.getBoundingClientRect().width
        : editing!.state.doc.line(1).length * editing!.defaultCharacterWidth;
      const box = toolsBox.current;
      const room = box?.offsetWidth ? box.offsetLeft - TOOLS_INSET : Infinity;
      setCrowded((was) => (editing && was) || CODE_INSET + reach > room);
    };
  });
  useLayoutEffect(() => {
    let left = false;
    const observer = new ResizeObserver(() => measure.current());
    observer.observe(place.current!);
    // A web font that loads later draws the code at another width.
    document.fonts?.ready.then(() => !left && measure.current());
    return () => {
      left = true;
      observer.disconnect();
    };
  }, []);

  // The colours are a small part of the editor, and are asked for at once, so the code is coloured
  // as soon as possible after it comes.
  useEffect(() => {
    if (highlight || !grammar) {
      return undefined;
    }
    let left = false;
    // Without them the code stays as it stands: readable.
    loadHighlight(grammar).then(
      () => !left && drawAgain(),
      () => {}
    );
    return () => {
      left = true;
    };
  }, [highlight, grammar]);

  // Asked for when someone clicks in code to type in, puts the focus in it by a key, or types, and
  // not before. Once it has loaded it takes the focus only from the code it stands in for, and
  // types the keys that waited for it only then. Should it not load, the code stops holding keys,
  // and the next click asks again.
  useEffect(() => {
    if (!wanted || !typedIn(grammar) || editor) {
      return undefined;
    }
    let left = false;
    loadEditor(grammar).then(
      () => {
        if (!left) {
          // What the browser selected meanwhile, as a second click of a double-click does.
          const lines = shownLines.current;
          const asked = intent.current;
          const active = document.activeElement;
          intent.current =
            !asked || !lines
              ? undefined
              : active === asked.stand
                ? asked
                : active === lines
                  ? { ...asked, ...selectionIn(lines) }
                  : undefined;
          if (!intent.current) {
            asked?.stand?.remove();
          }
          drawAgain();
        }
      },
      () => {
        if (!left) {
          intent.current?.stand?.remove();
          intent.current = undefined;
          setWanted(false);
        }
      }
    );
    return () => {
      left = true;
    };
  }, [wanted, editor, grammar]);

  // Code that can no longer be typed in forgets that someone asked to type in it.
  useEffect(() => {
    if (!typable) {
      intent.current?.stand?.remove();
      intent.current = undefined;
      setWanted(false);
    }
  }, [typable]);

  // In a layout effect, so the editor takes the place of the code that stood there in one paint.
  useLayoutEffect(() => {
    if (!editor) {
      return undefined;
    }
    held.current = shown;
    const typed = (doc: string) => {
      measure.current();
      clearTimeout(typing.current);
      if (doc !== held.current) {
        typing.current = setTimeout(() => {
          held.current = doc;
          // Sucrase draws such an element as it was opened, so it is not given on.
          const line = view.current && editor.misnamedTagLine(view.current);
          setMisnamed(line || undefined);
          if (!line) {
            latest.current.onChange?.(doc);
            // What the keys gave on is what is drawn, also where a control wrote in between.
            latest.current.onCaret?.(doc, undefined);
          }
        }, TYPING_MS);
      }
    };
    const stand = intent.current?.stand;
    if (stand?.value) {
      intent.current!.early.unshift({ text: stand.value, paste: false });
    }
    const mounted = editor.mount(
      host.current!,
      shown,
      ariaLabel,
      typed,
      (doc, at) => latest.current.onCaret?.(doc, at),
      () => latest.current.components,
      intent.current
    );
    // Once the editor has the focus, so the phone keeps its keyboard.
    stand?.remove();
    intent.current = undefined;
    latest.current.onCaret?.(shown, undefined);
    view.current = mounted;
    const takeBack = () =>
      setTimeout(() => {
        if (holding.current && document.activeElement?.tagName === 'IFRAME') {
          taken.current = true;
        }
      });
    mounted.contentDOM.addEventListener('blur', takeBack);
    return () => {
      mounted.contentDOM.removeEventListener('blur', takeBack);
      clearTimeout(typing.current);
      mounted.destroy();
      view.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the effect below follows `shown`
  }, [editor, ariaLabel]);

  // Code that changed elsewhere, by a reset, a control or another editor of the story, or that has
  // another form for the width of its place, wins over keys that are still to be given on.
  useLayoutEffect(() => {
    if (view.current && shown !== held.current) {
      clearTimeout(typing.current);
      setMisnamed(undefined);
      // The code is another, and not the same code in its form for another width.
      const changed = held.current !== code && held.current !== narrow;
      held.current = shown;
      editor?.replace(view.current, shown, changed);
    }
  }, [editor, shown, code, narrow]);

  // Until the editor is there, the code holds what it is given, and says so, as the editor would.
  useLayoutEffect(() => {
    if (!editor) {
      latest.current.onCaret?.(shown, undefined);
    }
  }, [editor, shown]);

  // In a layout effect, so the form for the width of the place is the one first painted.
  const toolCount = Number(copyable) + Number(Boolean(tools)) + Number(Boolean(onReset));
  useLayoutEffect(() => measure.current(), [shown, toolCount, editor]);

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
        : (highlight?.(shown) ?? shown.split('\n').map((text): Piece[] => [{ text, kind: '' }])),
    [editor, highlight, shown]
  );

  // Code of more than one line that does not compile says on which line, as its editor reads it.
  // An element closed by another name than it was opened with does not compile either.
  const doesNotCompile = misnamed !== undefined || error === STORY_CODE_DOES_NOT_COMPILE;
  const mistake =
    doesNotCompile &&
    view.current &&
    view.current.state.doc.lines > 1 &&
    (misnamed ?? editor?.mistakeLine(view.current));
  const said = mistake
    ? `This does not compile: see line ${mistake}.`
    : misnamed !== undefined
      ? STORY_CODE_DOES_NOT_COMPILE
      : error;

  // The editor starts with the selection the browser made in the code it stands in for.
  const want = (tap?: { x: number; y: number }) => {
    const lines = shownLines.current!;
    // A tap while the editor loads moves the stand-in and the caret to it, with the keyboard.
    if (tap && intent.current?.stand) {
      Object.assign(intent.current, tappedIn(lines, tap.x, tap.y));
      standAt(intent.current.stand, tap.x, tap.y);
      return;
    }
    if (!typable || wanted || intent.current) {
      return;
    }
    intent.current = tap
      ? {
          ...tappedIn(lines, tap.x, tap.y),
          focus: true,
          early: [],
          stand: standAt(standIn(place.current!, ariaLabel), tap.x, tap.y),
        }
      : { ...selectionIn(lines), focus: true, early: [] };
    setWanted(true);
  };
  const hold = (event: React.SyntheticEvent, what: Held) => {
    want();
    if (intent.current) {
      event.preventDefault();
      intent.current.early.push(what);
    }
  };
  // Text selected to be copied asks for nothing.
  const asks = typable && {
    tabIndex: 0,
    // A finger selects nothing where it taps; a mouse and a pen drag to select.
    onPointerDown: (event: React.PointerEvent) => {
      tapping.current = event.pointerType === 'touch';
    },
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      const tap = tapping.current;
      tapping.current = false;
      const selection = document.getSelection();
      if (!selection?.isCollapsed && event.currentTarget.contains(selection?.anchorNode ?? null)) {
        return;
      }
      want(tap ? { x: event.clientX, y: event.clientY } : undefined);
    },
    onFocus: (event: React.FocusEvent<HTMLElement>) =>
      event.currentTarget.matches(':focus-visible') && want(),
    onKeyDown: (event: React.KeyboardEvent) =>
      !own(event.nativeEvent) && hold(event, event.nativeEvent),
    onPaste: (event: React.ClipboardEvent) => {
      const text = event.clipboardData.getData('text/plain');
      if (text) {
        hold(event, { text, paste: true });
      }
    },
  };

  // The narrow form is copied as the code is written where there is room for it.
  const copy = () => {
    const text = view.current?.state.doc.toString() ?? shown;
    return createCopyToClipboardFunction()(text === narrow ? code : text).then(
      () => setCopied(true),
      // A page that is not served securely has no clipboard to copy to.
      () => {}
    );
  };

  return (
    <Wrapper
      ref={place}
      className={className}
      crowded={crowded}
      aria-busy={awaited || undefined}
      data-testid="story-code"
    >
      {!editor && (
        <Lines
          ref={shownLines}
          role="textbox"
          aria-readonly={!typable}
          aria-multiline
          aria-label={ariaLabel}
          {...asks}
        >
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
      {!awaited && (
        <Tools ref={toolsBox} role="group" aria-label="Code tools">
          {tools}
          {onReset && (
            <Button
              ariaLabel="Reset code"
              variant="ghost"
              size="small"
              padding="small"
              onClick={onReset}
            >
              <UndoIcon />
            </Button>
          )}
          {copyable && (
            <Button
              ariaLabel={copied ? 'Copied' : 'Copy code'}
              variant="ghost"
              size="small"
              padding="small"
              onClick={copy}
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
            </Button>
          )}
        </Tools>
      )}
      {said && <CodeError role="alert">{said}</CodeError>}
    </Wrapper>
  );
};
