import {
  LRLanguage,
  type Language,
  ensureSyntaxTree,
  syntaxHighlighting,
  syntaxTree,
} from '@codemirror/language';
import { Compartment, EditorState, type Extension, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { highlighter } from './highlight.ts';

// The type and the room around the text are those of the code `StoryCode` shows before the editor
// is there, so nothing moves when the editor takes its place. The colours are that code's too.
const look = EditorView.theme({
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit' },
  '.cm-content': { padding: '16px 0', caretColor: 'auto' },
  '.cm-line': { padding: '0 16px' },
  '.cm-line:first-child': { paddingRight: 'var(--sb-story-code-tools)' },
});

// The parser an editor reads code with: that of JSX, or of HTML, which is built the same way.
export type EditorParser = typeof import('@lezer/javascript').parser;

export const languageOf = (parser: EditorParser): Language => LRLanguage.define({ parser });

// The undo history and the keys that edit load with the first editor that gets the focus, so code
// that is only read never loads them.
const editing = new Compartment();
let loadingEditing: Promise<Extension> | undefined;
const whileTypedIn = EditorView.domEventHandlers({
  focus: (_, view) => {
    loadingEditing ??= import('./code-editing.ts').then((loaded) => loaded.editing);
    loadingEditing.then(
      (extension) => view.dispatch({ effects: editing.reconfigure(extension) }),
      // Tried again at the next focus. Until then the code can be typed in, without undo.
      () => (loadingEditing = undefined)
    );
  },
  // Code is typed or pasted here, never dropped: a drag can start in a page that frames this one.
  drop: () => true,
});

// An editor in `parent` that holds `doc`, coloured as `language` reads it. `onChange` hears the
// code after every change of it. `onCaret` hears it too, with where the caret is when someone put
// it there: by the pointer, a key, or the focus.
export function mount(
  parent: HTMLElement,
  {
    doc,
    language,
    label,
    onChange,
    onCaret,
  }: {
    doc: string;
    language: Language;
    label: string;
    onChange: (doc: string) => void;
    onCaret: (doc: string, at: number | undefined) => void;
  }
) {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        editing.of([]),
        whileTypedIn,
        EditorView.updateListener.of((update) => {
          const { doc, selection } = update.state;
          if (update.docChanged) {
            onChange(doc.toString());
          }
          const put = update.selectionSet || (update.focusChanged && update.view.hasFocus);
          if (update.docChanged || put) {
            onCaret(doc.toString(), put ? selection.main.head : undefined);
          }
        }),
        language,
        syntaxHighlighting(highlighter),
        look,
        EditorView.contentAttributes.of({ 'aria-label': label }),
      ],
    }),
  });
}

// The line of the first place the editor's parser cannot read, or nothing when it reads all of it.
// The parser notices that something is missing only at the next token, which may stand on a later
// line, so what is missing is said on the line of the code before it.
export function mistakeLine(view: EditorView): number | undefined {
  const { state } = view;
  let at: number | undefined;
  (ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state)).iterate({
    enter: (node) => {
      if (at === undefined && node.type.isError) {
        at = node.from === node.to ? state.sliceDoc(0, node.from).trimEnd().length : node.from;
      }
      return at === undefined;
    },
  });
  return at === undefined ? undefined : state.doc.lineAt(at).number;
}

// The name of a JSX tag, or nothing for a fragment's.
const tagName = (state: EditorState, tag: SyntaxNode | null) => {
  const name = ['JSXBuiltin', 'JSXIdentifier', 'JSXMemberExpression', 'JSXNamespacedName']
    .map((type) => tag?.getChild(type))
    .find(Boolean);
  return name ? state.sliceDoc(name.from, name.to).replace(/\s/g, '') : '';
};

// The line of the first JSX element that is closed by another name than it was opened with, which
// the editor's parser reads, and Sucrase draws as it was opened.
export function misnamedTagLine(view: EditorView): number | undefined {
  const { state } = view;
  let at: number | undefined;
  (ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state)).iterate({
    enter: (node) => {
      if (
        at === undefined &&
        node.name === 'JSXCloseTag' &&
        tagName(state, node.node) !== tagName(state, node.node.parent?.firstChild ?? null)
      ) {
        at = node.from;
      }
      return at === undefined;
    },
  });
  return at === undefined ? undefined : state.doc.lineAt(at).number;
}

// Puts `doc` in the editor. Only what differs is changed, so the rest of the code stays as drawn.
export function replace(view: EditorView, doc: string) {
  const held = view.state.doc.toString();
  if (held === doc) {
    return;
  }
  const most = Math.min(held.length, doc.length);
  let start = 0;
  while (start < most && held[start] === doc[start]) {
    start++;
  }
  let end = 0;
  while (end < most - start && held.at(-1 - end) === doc.at(-1 - end)) {
    end++;
  }
  view.dispatch({
    changes: { from: start, to: held.length - end, insert: doc.slice(start, doc.length - end) },
    // Undoing in the editor does not take back what was not typed in it.
    annotations: Transaction.addToHistory.of(false),
  });
}
