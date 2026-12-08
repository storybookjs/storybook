import { LRLanguage, type Language, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { type CodeParser, highlighter } from './highlight.ts';

// The type and the room around the text are those of the code `StoryCode` shows before the editor
// is there, so nothing moves when the editor takes its place. The colours are that code's too.
const look = EditorView.theme({
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit' },
  '.cm-content': { padding: '16px 0' },
  '.cm-line': { padding: '0 16px' },
  '.cm-line:first-child': { paddingRight: 'var(--sb-story-code-tools)' },
});

export const languageOf = (parser: CodeParser): Language => LRLanguage.define({ parser });

// A read-only editor in `parent` that holds `doc`, coloured as `language` reads it.
export function mount(
  parent: HTMLElement,
  { doc, language, label }: { doc: string; language: Language; label: string }
) {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorView.lineWrapping,
        language,
        syntaxHighlighting(highlighter),
        look,
        EditorView.contentAttributes.of({ 'aria-label': label }),
      ],
    }),
  });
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
  });
}
