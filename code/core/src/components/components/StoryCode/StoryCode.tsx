import type { ReactNode, RefObject } from 'react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { EditorView } from '@codemirror/view';
import { CheckIcon, CollapseIcon, CopyIcon, UndoIcon, UnfoldIcon } from '@storybook/icons';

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
import { DrawnCode, type Intent } from './DrawnCode.tsx';
import { editors, grammarOf, typedIn } from './grammars.ts';
import {
  CODE_INSET,
  CodeError,
  LINE_HEIGHT,
  SHOWN_LINES,
  TOOL_SIZE,
  TOOLS_INSET,
  columns,
} from './layout.ts';

const COPIED_MS = 2000;

// The code, with its tools in a column of their own beside it, so they never stand over the code,
// however long its lines and wherever it scrolls to.
const Wrapper = styled.div(({ theme }) => ({
  position: 'relative',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'start',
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
  // One colour a kind, for the editor and for the code that stands there before it.
  ...Object.fromEntries(
    (Object.keys(KIND_COLOURS) as CodeKind[]).map((kind) => [
      `.${kindClass(kind)}`,
      { color: lightDark(KIND_COLOURS[kind]) },
    ])
  ),
}));

// Under one another where the code is tall enough for them, else beside one another, so the tools
// never make the code taller.
const Tools = styled.div<{ stacked: boolean }>(({ stacked }) => ({
  gridColumn: 2,
  gridRow: 1,
  display: 'flex',
  flexDirection: stacked ? 'column' : 'row',
  padding: `${TOOLS_INSET}px ${TOOLS_INSET}px ${TOOLS_INSET}px 0`,
}));

/**
 * Whether the narrow form of the code suits its place better than the code as it is written: where
 * the code does not fit, the place is nearer the narrow form's width. A line a few columns too long
 * scrolls rather than the code losing half of its width. A character of a monospace font is about
 * 0.6em wide.
 */
function useNarrowPlace(
  place: RefObject<HTMLElement | null>,
  room: number,
  code: string,
  narrow?: string
) {
  const [placeColumns, setPlaceColumns] = useState(Infinity);
  const forms = narrow !== undefined;
  useLayoutEffect(() => {
    if (!forms) {
      return undefined;
    }
    const element = place.current!;
    const measure = () => {
      // A place that is hidden has no width to fit the code in.
      if (element.clientWidth) {
        const character = 0.6 * parseFloat(getComputedStyle(element).fontSize);
        setPlaceColumns((element.clientWidth - room) / character);
      }
    };
    // Before the first paint, so the form for the width of the place is the one first painted.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [place, room, forms]);
  if (narrow === undefined) {
    return false;
  }
  const wide = columns(code);
  const slim = columns(narrow);
  return slim < wide && placeColumns < (wide + slim) / 2;
}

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
   * Whether long code shows its first lines and scrolls, with a button in its corner that shows it
   * whole: for code that has something right under it that must stay in view, as a story's
   * controls.
   */
  collapsible?: boolean;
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
  collapsible = false,
  onChange,
  onCaret,
  components,
  onReset,
  error,
  className,
}: StoryCodeProps) => {
  const grammar = grammarOf(language);
  // Code that is typed in can be empty, and is still there.
  const awaited = code === '' && !onChange && !onReset;
  const typable = Boolean(onChange) && typedIn(grammar);
  const place = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | undefined>(undefined);
  // Once the editor is there: how someone asked for it, and the form of the code it opened with,
  // which it keeps whatever the width of its place, so a resize never replaces what is typed.
  const [opened, setOpened] = useState<{ intent?: Intent; narrow: boolean; wrap: boolean }>();
  if (opened && !typable) {
    setOpened(undefined);
  }
  const editor = opened && typedIn(grammar) ? editors.get(grammar) : undefined;
  // Code longer than its place shows can be shown whole, and folded back.
  const [expanded, setExpanded] = useState(false);
  const lines = (code: string) => code.split('\n').length;
  // Code that is still to come has no tools yet.
  const toolCount = awaited
    ? 0
    : Number(copyable) +
      Number(Boolean(tools)) +
      Number(Boolean(onReset)) +
      Number(collapsible && lines(narrow ?? code) > SHOWN_LINES);
  const stacked =
    2 * CODE_INSET + lines(narrow ?? code) * LINE_HEIGHT >= 2 * TOOLS_INSET + toolCount * TOOL_SIZE;
  const narrowPlace = useNarrowPlace(
    place,
    2 * CODE_INSET + (toolCount && TOOLS_INSET + (stacked ? 1 : toolCount) * TOOL_SIZE),
    code,
    narrow
  );
  const shown = (opened ? opened.narrow : narrowPlace) && narrow !== undefined ? narrow : code;
  // Where no form of the code is narrower than the one shown, a line that does not fit its place
  // wraps, so none runs out of it. A line that fits is drawn the same either way.
  const narrower = narrow !== undefined && columns(narrow) < columns(code);
  const wrap = opened ? opened.wrap : !narrower || shown === narrow;
  const long = collapsible && lines(shown) > SHOWN_LINES;

  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  // The narrow form is copied as the code is written where there is room for it.
  const copy = () => {
    const text = view.current?.state.doc.toString() ?? code;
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
      aria-busy={awaited || undefined}
      data-testid="story-code"
    >
      {editor && onChange ? (
        <editor.Editor
          editor={editor}
          intent={opened?.intent}
          shown={shown}
          code={code}
          narrow={narrow}
          label={ariaLabel}
          capped={long && !expanded}
          wrap={wrap}
          onChange={onChange}
          onCaret={onCaret}
          components={components}
          error={error}
          view={view}
        />
      ) : (
        <>
          <DrawnCode
            code={shown}
            grammar={grammar}
            typable={typable}
            label={ariaLabel}
            capped={long && !expanded}
            wrap={wrap}
            place={place}
            onCaret={onCaret}
            onEditor={(intent) => setOpened({ intent, narrow: shown !== code, wrap })}
          />
          {error && <CodeError role="alert">{error}</CodeError>}
        </>
      )}
      {toolCount > 0 && (
        <Tools role="group" aria-label="Code tools" stacked={stacked}>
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
          {long && (
            <Button
              ariaLabel={expanded ? 'Collapse code' : 'Expand code'}
              aria-expanded={expanded}
              variant="ghost"
              size="small"
              padding="small"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <CollapseIcon /> : <UnfoldIcon />}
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
    </Wrapper>
  );
};
