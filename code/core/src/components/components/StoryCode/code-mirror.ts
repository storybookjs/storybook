import {
  LRLanguage,
  type Language,
  ensureSyntaxTree,
  syntaxHighlighting,
  syntaxTree,
} from '@codemirror/language';
import { Compartment, EditorState, Transaction } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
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

// What typing needs loads when an editor first gets the focus, so code that is only read never
// loads it:
// - the undo history and the keys that edit;
// - CodeMirror's own language for JSX or HTML, which knows how its lines indent and what comments
//   them out, and closes a tag that is typed (it brings CodeMirror's completion along);
// - with `components`, what can be typed is offered.
// Keys pressed and text put in while it loads wait for it, in their order, and then act as every
// later key does. The browser would move the caret by what is drawn of the code, which is not all
// of it. Should it load slowly, holding starts in its first second only, and then lasts until it
// has loaded.
const editing = new Compartment();
const read = new Compartment();
const HOLD_MS = 1000;
function whileTypedIn(grammar: string, components: () => CodeComponents | undefined) {
  let loading: Promise<void> | undefined;
  let held: Held[] | undefined;
  let holding = false;
  const load = (view: EditorView) => {
    if (loading) {
      return;
    }
    held = [];
    holding = true;
    const late = setTimeout(() => (holding = false), HOLD_MS);
    loading = Promise.all([
      import('./code-editing.ts'),
      ownLanguage(grammar),
      components() && import('./code-completion.ts'),
    ])
      .then(async ([{ editing: tools }, own, completing]) => {
        const offered = await completing?.completion(components);
        view.dispatch({
          effects: [
            editing.reconfigure([tools, own.autoCloseTags, offered || []]),
            read.reconfigure(own.language),
          ],
        });
      })
      // Tried again at the next focus. Until then the code can be typed in, without undo.
      .catch(() => (loading = undefined))
      .finally(() => {
        clearTimeout(late);
        holding = false;
        const waited = held ?? [];
        held = undefined;
        waited.forEach((one) => press(view, one));
      });
  };
  const hold = (event: Event, what: Held) => {
    if (!held || (!holding && held.length === 0)) {
      return false;
    }
    event.preventDefault();
    held.push(what);
    return true;
  };
  return [
    editing.of([]),
    EditorView.domEventHandlers({
      focus: (_, view) => void load(view),
      keydown: (event) => !own(event) && hold(event, event),
      // CodeMirror puts a paste in at once, before the keys that wait.
      paste: (event) => {
        const text = event.clipboardData?.getData('text/plain');
        return !!text && hold(event, { text, paste: true });
      },
      beforeinput: (event) =>
        event.cancelable &&
        event.inputType === 'insertText' &&
        !!event.data &&
        hold(event, { text: event.data, paste: false }),
      // Code is typed or pasted here, never dropped: a drag can start in a page that frames this one.
      drop: () => true,
    }),
  ];
}

// CodeMirror's own language for the grammar, and what closes a tag that is typed in it. A template's
// tag such as `<Button />` closes itself, as it does in JSX, and a closing tag whose name has a
// hyphen, as `</my-card>`, goes back to the indent of its opening one too, as HTML's own rule
// leaves it where it is.
async function ownLanguage(grammar: string) {
  if (grammar === 'jsx') {
    const { tsxLanguage, autoCloseTags } = await import('@codemirror/lang-javascript');
    return { language: tsxLanguage, autoCloseTags };
  }
  const { htmlLanguage, autoCloseTags } = await import('@codemirror/lang-html');
  return {
    language: htmlLanguage.configure({ dialect: 'selfClosing' }),
    autoCloseTags: [autoCloseTags, htmlLanguage.data.of({ indentOnInput: /^\s*<\/[\w.:-]+>$/ })],
  };
}

// What waits: a key, or text that was typed or pasted.
type Held = KeyboardEvent | { text: string; paste: boolean };

// A key the browser or a keyboard does itself: one that composes or is still to be composed, one
// that leaves the editor, Escape and the function keys, and the clipboard's, whose text comes as a
// paste, on whatever layout.
const own = (event: KeyboardEvent) =>
  event.isComposing ||
  event.keyCode === 229 ||
  ['Dead', 'Unidentified', 'Tab', 'Escape', 'Insert'].includes(event.key) ||
  /^F\d+$/.test(event.key) ||
  (event.shiftKey && event.key === 'Delete') ||
  ((event.ctrlKey || event.metaKey) &&
    (/^[cvx]$/i.test(event.key) || ['KeyC', 'KeyV', 'KeyX'].includes(event.code)));

// A key or a text as the editor takes it: by its keys, as a character that is typed, or as a
// paste, which CodeMirror's own handler puts in. A character can come with Ctrl and Alt both, as
// AltGr gives it.
function press(view: EditorView, held: Held) {
  if (!(held instanceof KeyboardEvent) && held.paste) {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', held.text);
    view.contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData, cancelable: true }));
    return;
  }
  const typed =
    held instanceof KeyboardEvent
      ? !runScopeHandlers(view, held, 'editor') &&
        [...held.key].length === 1 &&
        !held.metaKey &&
        (!held.ctrlKey || held.altKey) &&
        held.key
      : held.text;
  if (!typed) {
    return;
  }
  const { from, to } = view.state.selection.main;
  const insert = () =>
    view.state.update(view.state.replaceSelection(typed), {
      userEvent: 'input.type',
      scrollIntoView: true,
    });
  if (
    !view.state
      .facet(EditorView.inputHandler)
      .some((handler) => handler(view, from, to, typed, insert))
  ) {
    view.dispatch(insert());
  }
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
        whileTypedIn(grammar, components),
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
// A change of the code is a step of the editor's history, as one typed in it is, so a value that a
// control wrote is taken back by undo; the same code in another form is not.
export function replace(view: EditorView, doc: string, changed: boolean) {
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
    annotations: Transaction.addToHistory.of(changed),
    // Not joined to what was typed just before, as typing is.
    userEvent: 'set',
  });
}
