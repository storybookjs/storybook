import type { MutableRefObject } from 'react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { EditorView } from '@codemirror/view';

import { STORY_CODE_DOES_NOT_COMPILE } from 'storybook/internal/core-events';

import { styled } from 'storybook/theming/emotion';

import type { CodeComponents } from './code-completion.ts';
import type { Intent } from './DrawnCode.tsx';
import type { LoadedEditor } from './grammars.ts';
import { CodeError, belowTools, columns, shownLines } from './layout.ts';

// Half-typed code is an error most of the time, so it is not given on before the keys are still.
const TYPING_MS = 200;

// The editor scrolls in its own scroller, which keeps the caret in view as it is typed.
const Host = styled.div<{ first: number; tools: number; capped: boolean }>(
  ({ first, tools, capped }) => ({
    ...belowTools(first, tools),
    '.cm-editor': shownLines(capped),
  })
);

/**
 * The story's play function may take the focus into the frame the story is drawn in, to open what
 * the story shows, and pulling it back before the story has settled can close that again. So the
 * focus the editor loses to a frame while `holdsFocus` is taken back once it is false again, if the
 * frame still has it. Returns what hears the editor lose the focus.
 */
function useTakeBack(view: MutableRefObject<EditorView | undefined>, holdsFocus: boolean) {
  const holding = useRef(holdsFocus);
  const taken = useRef(false);
  useLayoutEffect(() => {
    holding.current = holdsFocus;
  });
  useEffect(() => {
    if (!holdsFocus && taken.current) {
      taken.current = false;
      if (document.activeElement?.tagName === 'IFRAME') {
        view.current?.focus();
      }
    }
  }, [view, holdsFocus]);
  return () =>
    setTimeout(() => {
      if (holding.current && document.activeElement?.tagName === 'IFRAME') {
        taken.current = true;
      }
    });
}

/**
 * The code in its CodeMirror editor, from the code `shown` and how someone asked for it, `intent`.
 * What is typed is given on once the keys are still. When `shown` changes to anything else than
 * the editor took from it or gave on, by a reset, a control or another editor of the story, the
 * editor follows: a step of its history, so undo takes it back, unless it is the same code in its
 * other form, `code` or `narrow`.
 */
export function Editor({
  editor,
  intent,
  shown,
  code,
  narrow,
  label,
  tools,
  capped,
  onChange,
  onCaret,
  components,
  holdsFocus,
  error,
  view,
}: {
  editor: LoadedEditor;
  intent: Intent | undefined;
  shown: string;
  code: string;
  narrow: string | undefined;
  label: string;
  tools: number;
  capped: boolean;
  onChange: (code: string) => void;
  onCaret?: (code: string, at: number | undefined) => void;
  components?: CodeComponents;
  holdsFocus: boolean;
  error?: string;
  view: MutableRefObject<EditorView | undefined>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ onChange, onCaret, components });
  useLayoutEffect(() => {
    latest.current = { onChange, onCaret, components };
  });
  // What the editor took from `shown` or gave on last.
  const held = useRef(shown);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The line of an element the code closes by another name than it opened it with.
  const [misnamed, setMisnamed] = useState<number>();
  // The columns of its first line. The code moves below the tools at most once while it is typed
  // in, and never back up under the caret.
  const [first, setFirst] = useState(() => columns(shown.split('\n', 1)[0]));
  const starting = useRef(intent);
  const lost = useTakeBack(view, holdsFocus);

  // In a layout effect, so the editor takes the place of the code that stood there in one paint.
  useLayoutEffect(() => {
    const asked = starting.current;
    starting.current = undefined;
    held.current = shown;
    const typed = (doc: string) => {
      setFirst((was) => Math.max(was, columns(doc.split('\n', 1)[0])));
      clearTimeout(typing.current);
      if (doc !== held.current) {
        typing.current = setTimeout(() => {
          held.current = doc;
          // Sucrase draws such an element as it was opened, so it is not given on.
          const line = editor.misnamedTagLine(mounted);
          setMisnamed(line);
          if (!line) {
            latest.current.onChange(doc);
            // What the keys gave on is what is drawn, also where a control wrote in between.
            latest.current.onCaret?.(doc, undefined);
          }
        }, TYPING_MS);
      }
    };
    latest.current.onCaret?.(shown, undefined);
    // What was typed into the stand-in of a tap comes before any key held after it.
    const stood = asked?.stand?.value;
    const mounted = editor.mount(host.current!, {
      doc: shown,
      prepared: editor.prepared,
      label,
      onChange: typed,
      onCaret: (doc, at) => latest.current.onCaret?.(doc, at),
      components: () => latest.current.components,
      ...asked,
      early: [...(stood ? [{ text: stood, paste: false }] : []), ...(asked?.early ?? [])],
    });
    // Once the editor has the focus, so the phone keeps its keyboard.
    asked?.stand?.remove();
    // Scrolled where the code that stood there was, once the editor knows how tall its lines are.
    const scroll = asked?.scroll;
    if (scroll) {
      mounted.requestMeasure({
        read: () => {},
        write: () => {
          mounted.scrollDOM.scrollTop = scroll.top;
          mounted.scrollDOM.scrollLeft = scroll.left;
        },
      });
    }
    view.current = mounted;
    return () => {
      clearTimeout(typing.current);
      mounted.destroy();
      view.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the effect below follows `shown`
  }, [editor, label]);

  useLayoutEffect(() => {
    if (view.current && shown !== held.current) {
      clearTimeout(typing.current);
      setMisnamed(undefined);
      const changed = held.current !== code && held.current !== narrow;
      held.current = shown;
      editor.replace(view.current, shown, changed);
    }
  }, [view, editor, shown, code, narrow]);

  // Code of more than one line that does not compile says on which line, as its editor reads it.
  // An element closed by another name than it was opened with does not compile either.
  const doesNotCompile = misnamed !== undefined || error === STORY_CODE_DOES_NOT_COMPILE;
  const mistake =
    doesNotCompile &&
    view.current &&
    view.current.state.doc.lines > 1 &&
    (misnamed ?? editor.mistakeLine(view.current));
  const said = mistake
    ? `This does not compile: see line ${mistake}.`
    : misnamed !== undefined
      ? STORY_CODE_DOES_NOT_COMPILE
      : error;

  return (
    <>
      <Host ref={host} first={first} tools={tools} capped={capped} onBlur={lost} />
      {said && <CodeError role="alert">{said}</CodeError>}
    </>
  );
}
