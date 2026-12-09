import {
  LRLanguage,
  type Language,
  ensureSyntaxTree,
  syntaxHighlighting,
  syntaxTree,
} from '@codemirror/language';
import { Compartment, EditorState, type Extension, Transaction } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { lightDark } from './code-colours.ts';
import type { CodeComponents } from './code-completion.ts';
import { highlighter } from './highlight.ts';

// The type and the room around the text are those of the code `StoryCode` shows before the editor
// is there, so nothing moves when the editor takes its place. The colours are that code's too.
const look = EditorView.theme({
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit' },
  '.cm-content': { padding: '16px 0', caretColor: 'auto' },
  '.cm-line': { padding: '0 16px' },
  '.cm-line:first-child': { paddingRight: 'var(--sb-story-code-tools)' },
  '.cm-content ::selection': { backgroundColor: lightDark(['#c8e1ff', '#2f4f6f']) },
});

// The parser an editor reads code with: that of JSX, or of HTML, which is built the same way.
export type EditorParser = typeof import('@lezer/javascript').parser;

export const languageOf = (parser: EditorParser): Language => LRLanguage.define({ parser });

// The undo history and the keys that edit load with the first editor that gets the focus, so code
// that is only read never loads them.
const editing = new Compartment();
const notEditing: Extension = [];
let loadingEditing: Promise<Extension> | undefined;
const whileTypedIn = EditorView.domEventHandlers({
  focus: (_, view) => {
    loadingEditing ??= import('./code-editing.ts').then((loaded) => loaded.editing);
    loadingEditing.then(
      (extension) => {
        if (editing.get(view.state) === notEditing) {
          view.dispatch({ effects: editing.reconfigure(extension) });
        }
      },
      // Tried again at the next focus. Until then the code can be typed in, without undo.
      () => (loadingEditing = undefined)
    );
  },
  // Code is typed or pasted here, never dropped: a drag can start in a page that frames this one.
  drop: () => true,
});

// What typing brings loads with the first key pressed in an editor but Tab, which leaves it, or
// the first input, and not with a click or the focus. JSX is then read as CodeMirror's own language
// for it, which knows how its lines indent and what comments them out, and its tags close
// themselves; that package brings CodeMirror's completion along. And with `components`, what can be
// typed is offered: a typed character and the keys that ask open the list.
const read = new Compartment();
const typing = new Compartment();
const notTyping: Extension = [];
function whileTyping(grammar: string, components: () => CodeComponents | undefined) {
  let loading: Promise<void> | undefined;
  let asked = false;
  const load = (view: EditorView, open: boolean) => {
    if (typing.get(view.state) !== notTyping) {
      return false;
    }
    asked ||= open;
    // Once for the editor; the list opens if a key asked for it while it loaded.
    loading ??= Promise.all([
      grammar === 'jsx' ? import('@codemirror/lang-javascript') : undefined,
      components() && import('./code-completion.ts'),
    ])
      .then(async ([jsx, completing]) => {
        const offered = await completing?.completion(components);
        view.dispatch({
          effects: [
            typing.reconfigure([jsx?.autoCloseTags ?? [], offered || []]),
            ...(jsx ? [read.reconfigure(jsx.tsxLanguage)] : []),
          ],
        });
        if (offered && asked && view.hasFocus) {
          completing?.startCompletion(view);
        }
      })
      // Tried again at the next key. Until then the code is typed as it was.
      .catch(() => {
        loading = undefined;
        asked = false;
      });
    return Boolean(components());
  };
  const ask = (view: EditorView) => load(view, true);
  return [
    typing.of(notTyping),
    // Every key is seen, also one that a keymap takes.
    EditorView.domEventObservers({
      keydown: ({ key }, view) => {
        if (key !== 'Tab') {
          load(view, false);
        }
      },
    }),
    EditorView.updateListener.of(({ view, transactions }) => {
      if (transactions.some((transaction) => transaction.isUserEvent('input'))) {
        // A new line is no character, also where the browser typed it before the keys had loaded.
        const typed = transactions.some((transaction) => {
          let newLine = false;
          transaction.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
            newLine ||= inserted.lines > 1;
          });
          return transaction.isUserEvent('input.type') && !newLine;
        });
        load(view, typed);
      }
    }),
    // The keys of CodeMirror's `completionKeymap`, which takes them once it has loaded.
    keymap.of([
      { key: 'Ctrl-Space', run: ask },
      { mac: 'Alt-`', run: ask },
      { mac: 'Alt-i', run: ask },
    ]),
  ];
}

// An editor in `parent` that holds `doc`, coloured as `language` reads its `grammar`. `onChange`
// hears the code after every change of it. `onCaret` hears it too, with where the caret is when
// someone put it there: by the pointer, a key, or the focus. `components` is what it offers while
// it is typed in.
export function mount(
  parent: HTMLElement,
  {
    doc,
    language,
    grammar,
    label,
    onChange,
    onCaret,
    components,
  }: {
    doc: string;
    language: Language;
    grammar: string;
    label: string;
    onChange: (doc: string) => void;
    onCaret: (doc: string, at: number | undefined) => void;
    components: () => CodeComponents | undefined;
  }
) {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        editing.of(notEditing),
        whileTypedIn,
        whileTyping(grammar, components),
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
        read.of(language),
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
