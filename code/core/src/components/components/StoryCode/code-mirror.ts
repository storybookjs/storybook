import { syntaxHighlighting, ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorState, RangeSetBuilder, Transaction } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  runScopeHandlers,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { codeLanguage } from '../../../code-element/index.ts';
import { lightDark } from './code-colours.ts';
import { type CodeComponents, completion } from './code-completion.ts';
import { editing } from './code-editing.ts';
import type { Held } from './held-keys.ts';
import { highlighter } from './highlight.ts';
import { hanging } from './layout.ts';

// The type and the room around the text are those of the code `StoryCode` shows before the editor
// is there, so nothing moves when the editor takes its place. The colours are that code's too.
const look = EditorView.theme({
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit' },
  '.cm-content': { padding: '16px 0', caretColor: 'auto' },
  '.cm-line': { padding: '0 16px' },
  // The room of the tools over the code's corner, as the code before the editor keeps it.
  '.cm-line:first-child': { paddingRight: 'var(--story-code-end, 16px)' },
  '.cm-content ::selection': { backgroundColor: lightDark(['#c8e1ff', '#2f4f6f']) },
});

// The lines in view, each hanging as the code that stands before the editor hangs it, where they
// wrap.
const hangingLines = (view: EditorView) => {
  const lines = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    for (let at = from; at <= to;) {
      const line = view.state.doc.lineAt(at);
      const { paddingLeft, textIndent } = hanging(line.text);
      lines.add(
        line.from,
        line.from,
        Decoration.line({
          attributes: { style: `padding-left: ${paddingLeft}; text-indent: ${textIndent}` },
        })
      );
      at = line.to + 1;
    }
  }
  return lines.finish();
};
const hangs = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = hangingLines(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = hangingLines(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
);
// CodeMirror's own language for the grammar, which knows how its lines indent and what comments
// them out, and what closes a tag that is typed in it. A template's tag such as `<Button />` closes
// itself, as it does in JSX, and a closing tag whose name has a hyphen, as `</my-card>`, goes back
// to the indent of its opening one too, as HTML's own rule leaves it where it is.
async function ownLanguage(grammar: 'jsx' | 'html') {
  if (grammar === 'jsx') {
    const { tsxLanguage, autoCloseTags } = await import('@codemirror/lang-javascript');
    return [tsxLanguage, autoCloseTags];
  }
  const { htmlLanguage, autoCloseTags } = await import('@codemirror/lang-html');
  return [
    htmlLanguage.configure({ dialect: 'selfClosing' }),
    autoCloseTags,
    htmlLanguage.data.of({ indentOnInput: /^\s*<\/[\w.:-]+>$/ }),
  ];
}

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

// What typing in `grammar` needs, all of it, so the first key acts as every later one: the undo
// history and the keys that edit, CodeMirror's own language, and what can be typed offered.
export async function prepare(grammar: 'jsx' | 'html') {
  const [language, offered] = await Promise.all([ownLanguage(grammar), codeLanguage()]);
  return { language, offered };
}

// An editor in `parent` that holds `doc`, with what `prepare` gave. `onChange` hears the code after
// every change of it. `onCaret` hears it too, with where the caret is when someone put it there: by
// the pointer, a key, or the focus. `components` is what it offers while it is typed in. It starts
// with the selection from `anchor` to `head`. With `focus` it takes the focus, and types `early`, the
// keys and the text that came before it was there.
export function mount(
  parent: HTMLElement,
  {
    doc,
    prepared: { language, offered },
    label,
    onChange,
    onCaret,
    components,
    anchor = 0,
    head = anchor,
    focus,
    early = [],
    wrap = false,
  }: {
    doc: string;
    prepared: Awaited<ReturnType<typeof prepare>>;
    label: string;
    onChange: (doc: string) => void;
    onCaret: (doc: string, at: number | undefined) => void;
    components: () => CodeComponents | undefined;
    anchor?: number;
    head?: number;
    focus?: boolean;
    early?: Held[];
    wrap?: boolean;
  }
) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      selection: { anchor: Math.min(anchor, doc.length), head: Math.min(head, doc.length) },
      extensions: [
        editing,
        language,
        completion(offered, components),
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
        // Code is typed or pasted here, never dropped: a drag can start in a page that frames this one.
        EditorView.domEventHandlers({ drop: () => true }),
        syntaxHighlighting(highlighter),
        look,
        // The caret is in view where it is clear of the tools too.
        EditorView.scrollMargins.of((view) => ({
          right: parseFloat(getComputedStyle(view.dom).getPropertyValue('--story-code-end')) || 0,
        })),
        wrap ? [EditorView.lineWrapping, hangs] : [],
        EditorView.contentAttributes.of({ 'aria-label': label }),
      ],
    }),
  });
  if (focus) {
    view.focus();
    early.forEach((held) => press(view, held));
  }
  return view;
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

// Puts `doc` in the editor. Only what differs is changed, so the rest of the code stays as drawn,
// and the caret in view of the editor, without moving the page: a control writes in the element the
// caret is in. A change of the code is a step of the editor's history, as one typed in it is, so a
// value that a control wrote is taken back by undo; the same code in another form is not.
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
  const { top, bottom } = view.lineBlockAt(view.state.selection.main.head);
  const scroller = view.scrollDOM;
  const above = view.documentPadding.top;
  scroller.scrollTop = Math.min(
    Math.max(scroller.scrollTop, above + bottom - scroller.clientHeight),
    above + top
  );
}
