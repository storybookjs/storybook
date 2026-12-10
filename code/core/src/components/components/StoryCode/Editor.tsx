import type { MutableRefObject } from 'react';
import React, { useLayoutEffect, useRef, useState } from 'react';

import type { EditorView } from '@codemirror/view';

import type { StoryCodeError } from 'storybook/internal/core-events';

import { styled } from 'storybook/theming/emotion';

import type { CodeComponents } from './code-completion.ts';
import type { Intent } from './DrawnCode.tsx';
import { CodeError, saidOf, shownLines } from './layout.ts';

// CodeMirror, with what typing in the code's grammar needs.
type CodeMirror = typeof import('./code-mirror.ts');
type Prepared = CodeMirror & { prepared: Awaited<ReturnType<CodeMirror['prepare']>> };

// Half-typed code is an error most of the time, so it is not given on before the keys are still.
const TYPING_MS = 200;

// The editor scrolls in its own scroller, which keeps the caret in view as it is typed.
const Host = styled.div<{ capped: boolean }>(({ capped }) => ({
  minWidth: 0,
  '.cm-editor': shownLines(capped),
}));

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
  capped,
  wrap,
  onChange,
  onCaret,
  components,
  error,
  view,
}: {
  editor: Prepared;
  intent: Intent | undefined;
  shown: string;
  code: string;
  narrow: string | undefined;
  label: string;
  capped: boolean;
  wrap: boolean;
  onChange: (code: string) => void;
  onCaret?: (code: string, at: number | undefined) => void;
  components?: CodeComponents;
  error?: StoryCodeError;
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
  const starting = useRef(intent);

  // In a layout effect, so the editor takes the place of the code that stood there in one paint.
  useLayoutEffect(() => {
    const asked = starting.current;
    starting.current = undefined;
    held.current = shown;
    const typed = (doc: string) => {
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
      wrap,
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

  // Code typed past the lines it shows scrolls, with the caret in view.
  useLayoutEffect(() => {
    if (capped && view.current?.hasFocus) {
      view.current.dispatch({ scrollIntoView: true });
    }
  }, [view, capped]);

  // Code of more than one line that does not compile says on which line: the renderer's, or as its
  // editor reads it. An element closed by another name than it was opened with does not compile.
  const failed = misnamed !== undefined ? { compiles: false as const, line: misnamed } : error;
  const lines = view.current?.state.doc.lines ?? 0;
  const said =
    failed &&
    saidOf(
      failed,
      lines > 1 && 'compiles' in failed
        ? (failed.line ?? editor.mistakeLine(view.current!))
        : undefined
    );

  return (
    <>
      <Host ref={host} capped={capped} />
      {said && <CodeError role="alert">{said}</CodeError>}
    </>
  );
}
