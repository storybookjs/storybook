import type { RefObject } from 'react';
import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';

import { styled } from 'storybook/theming/emotion';

import { type Grammar, editors, highlights, typedIn } from './grammars.ts';
import { type Held, own } from './held-keys.ts';
import type { Piece } from './highlight.ts';
import { CODE_INSET, LINE_HEIGHT, hanging, shownLines } from './layout.ts';

/**
 * What someone did that asked for the editor: where they put the caret, and the keys and text that
 * came before the editor. After a tap, `stand` holds the focus and what is typed until the editor
 * is there.
 */
export interface Intent {
  anchor?: number;
  head?: number;
  focus: boolean;
  early: Held[];
  stand?: HTMLTextAreaElement;
  // Where the code was scrolled to, which the editor scrolls to as well.
  scroll?: { top: number; left: number };
}

// The place in the code of the caret a click at `x` and `y` puts in the `lines` that show it, or
// nothing for a point elsewhere. A line is a block: a range's text has no break between them.
function caretAt(lines: HTMLElement, x: number, y: number) {
  const point = document.caretPositionFromPoint(x, y);
  let line: Node | null = point?.offsetNode ?? null;
  while (line && line.parentNode !== lines) {
    line = line.parentNode;
  }
  if (!point || !line) {
    return {};
  }
  const before = document.createRange();
  before.setStart(lines, 0);
  before.setEnd(point.offsetNode, point.offset);
  // A break of `\r\n` is one place, as in the editor.
  const at =
    before.toString().replace(/\r/g, '').length +
    Array.prototype.indexOf.call(lines.children, line);
  return { anchor: at, head: at };
}

// A phone opens its keyboard only for something editable that gets the focus during the tap, and
// the editor comes after it. So a tap puts the focus in this, at the tap so nothing scrolls, and it
// holds what is typed until the editor is there. Its type is too large for a phone to zoom in.
function standIn(place: HTMLElement, label: string, x: number, y: number) {
  const stand = document.createElement('textarea');
  const box = place.getBoundingClientRect();
  Object.assign(stand.style, {
    position: 'absolute',
    left: `${x - box.left}px`,
    top: `${y - box.top}px`,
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
  stand.focus({ preventScroll: true });
  return stand;
}

// What a loader has for `key`, and the component drawn again once it has it.
function useLoaded<Key, Value>(
  loader: { get: (key: Key) => Value | undefined; load: (key: Key) => Promise<Value> },
  key: Key | undefined
) {
  const [, loaded] = useReducer((count: number) => count + 1, 0);
  const value = key === undefined ? undefined : loader.get(key);
  useEffect(() => {
    if (key === undefined || value) {
      return undefined;
    }
    let left = false;
    // Without it the code stays as it stands: readable.
    loader.load(key).then(
      () => !left && loaded(),
      () => {}
    );
    return () => {
      left = true;
    };
  }, [loader, key, value]);
  return value;
}

const Lines = styled.pre<{ capped: boolean; wrapped: boolean }>(({ capped, wrapped }) => ({
  margin: 0,
  padding: `${CODE_INSET}px 0`,
  font: 'inherit',
  color: 'inherit',
  background: 'none',
  // A line that does not fit scrolls, also on a page whose own style wraps a `pre`, and where
  // `wrapped`, wraps as the editor's lines wrap, hanging under its indent.
  whiteSpace: wrapped ? 'break-spaces' : 'pre',
  ...(wrapped && { wordBreak: 'break-word' as const, overflowWrap: 'anywhere' as const }),
  overflowX: wrapped ? 'hidden' : 'auto',
  '> span': {
    display: 'block',
    width: wrapped ? 'auto' : 'fit-content',
    padding: `0 ${CODE_INSET}px`,
    minHeight: LINE_HEIGHT,
  },
  // The room of the tools over the code's corner.
  '> span:first-of-type': { paddingInlineEnd: 'var(--story-code-end)' },
  ...shownLines(capped),
}));

/**
 * The code as it stands before its editor: a block a line, in the editor's colours, with the same
 * room around the text, so nothing moves when the editor takes its place. Code that can be typed in
 * asks for the editor when someone clicks in it, types in it, or reaches it by Tab, and not before,
 * so a page nobody types on loads nothing of it. Selecting text to copy asks for nothing. Once the
 * editor has loaded, `onEditor` hears how it starts: with the caret where someone clicked, and the
 * keys that came before it, or without the focus where the focus has left the code. Should it not
 * load, the code stops holding keys, and the next click asks again.
 */
export function DrawnCode({
  code,
  grammar,
  typable,
  label,
  capped,
  wrap,
  place,
  onCaret,
  onEditor,
}: {
  code: string;
  grammar: Grammar | undefined;
  typable: boolean;
  label: string;
  capped: boolean;
  wrap: boolean;
  place: RefObject<HTMLElement | null>;
  onCaret?: (code: string, at: undefined) => void;
  onEditor: (intent: Intent) => void;
}) {
  const highlight = useLoaded(highlights, grammar);
  const lines = useRef<HTMLPreElement>(null);
  const intent = useRef<Intent>(undefined);
  const handed = useRef<Intent>(undefined);
  const tapping = useRef(false);
  const [asked, setAsked] = useState(false);
  if (asked && !typable) {
    setAsked(false);
  }
  const latest = useRef({ onCaret, onEditor });
  useLayoutEffect(() => {
    latest.current = { onCaret, onEditor };
  });

  // Until the editor is there, the code says what it holds whenever that changes, as the editor
  // would.
  useLayoutEffect(() => {
    latest.current.onCaret?.(code, undefined);
  }, [code]);

  useEffect(() => {
    if (!asked || !typedIn(grammar)) {
      return undefined;
    }
    let left = false;
    editors.load(grammar).then(
      () => {
        if (left) {
          return;
        }
        const wanted = intent.current;
        // Asked for in a grammar the code is no longer in.
        if (!wanted) {
          setAsked(false);
          return;
        }
        const { scrollTop, scrollLeft } = lines.current!;
        wanted.scroll = { top: scrollTop, left: scrollLeft };
        // Unless the focus has left the code meanwhile. Keys that come until the editor is there
        // still wait in what is handed over.
        const active = document.activeElement;
        if (active === wanted.stand || active === lines.current) {
          handed.current = wanted;
          latest.current.onEditor(wanted);
        } else {
          wanted.stand?.remove();
          intent.current = undefined;
          latest.current.onEditor({ focus: false, early: [], scroll: wanted.scroll });
        }
      },
      () => !left && setAsked(false)
    );
    return () => {
      left = true;
      if (intent.current !== handed.current) {
        intent.current?.stand?.remove();
      }
      intent.current = undefined;
    };
  }, [asked, grammar]);

  // Keys and text that come before the editor ask for it, and wait for it, in their order.
  const hold = (event: Event, what: Held) => {
    want();
    if (intent.current) {
      event.preventDefault();
      intent.current.early.push(what);
    }
  };
  const holdKey = (event: KeyboardEvent) => !own(event) && hold(event, event);
  const holdPaste = (event: ClipboardEvent) => {
    const text = event.clipboardData?.getData('text/plain');
    if (text) {
      hold(event, { text, paste: true });
    }
  };
  // Where a click puts the caret, and after a tap the stand-in that takes the focus there. A
  // click that points at no place in the code, as one a script sends, puts it nowhere.
  const clicked = (
    { clientX: x, clientY: y }: { clientX: number; clientY: number },
    tap: boolean
  ) => {
    const caret = caretAt(lines.current!, x, y);
    if (!tap) {
      return caret;
    }
    const stand = standIn(place.current!, label, x, y);
    stand.addEventListener('keydown', holdKey);
    stand.addEventListener('paste', holdPaste);
    return { ...caret, stand };
  };
  const want = (click?: { clientX: number; clientY: number }, tap = false) => {
    const asking = intent.current;
    // A click while the editor loads moves the caret there, and a tap the keyboard with it.
    if (
      asking &&
      click &&
      (tap || caretAt(lines.current!, click.clientX, click.clientY).anchor !== undefined)
    ) {
      asking.stand?.remove();
      Object.assign(
        asking,
        { anchor: undefined, head: undefined, stand: undefined },
        clicked(click, tap)
      );
    }
    if (!typable || asking) {
      return;
    }
    intent.current = { focus: true, early: [], ...(click && clicked(click, tap)) };
    setAsked(true);
  };
  const asks = typable && {
    tabIndex: 0,
    // A finger selects nothing where it taps; a mouse and a pen drag to select.
    onPointerDown: (event: React.PointerEvent) => {
      tapping.current = event.pointerType === 'touch';
    },
    // Text selected to be copied asks for nothing.
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      const tap = tapping.current;
      tapping.current = false;
      const selection = document.getSelection();
      if (selection?.isCollapsed || !event.currentTarget.contains(selection?.anchorNode ?? null)) {
        want(event, tap);
      }
    },
    onFocus: (event: React.FocusEvent<HTMLElement>) =>
      event.currentTarget.matches(':focus-visible') && want(),
    onKeyDown: (event: React.KeyboardEvent) => holdKey(event.nativeEvent),
    onPaste: (event: React.ClipboardEvent) => holdPaste(event.nativeEvent),
  };

  const drawn = useMemo(
    () => highlight?.(code) ?? code.split('\n').map((text): Piece[] => [{ text, kind: '' }]),
    [highlight, code]
  );

  return (
    <Lines
      ref={lines}
      capped={capped}
      wrapped={wrap}
      role="textbox"
      aria-readonly={!typable}
      aria-multiline
      aria-label={label}
      {...asks}
    >
      {drawn.map((line, index) => (
        <span key={index} style={wrap ? hanging(line.map(({ text }) => text).join('')) : undefined}>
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
  );
}
