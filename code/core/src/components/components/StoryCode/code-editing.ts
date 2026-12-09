import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import { EditorView, keymap } from '@codemirror/view';

import { lightDark } from './code-colours.ts';

// Chrome leaves an empty last line behind when it types over a selection that reaches the last
// line, so the editor replaces a selection itself.
const typeOverSelection = EditorView.domEventHandlers({
  beforeinput: (event, view) => {
    if (event.inputType !== 'insertText' || !event.data || view.state.selection.main.empty) {
      return false;
    }
    view.dispatch(view.state.replaceSelection(event.data), {
      userEvent: 'input.type',
      scrollIntoView: true,
    });
    return true;
  },
});

const look = EditorView.theme({
  '.cm-matchingBracket': {
    backgroundColor: lightDark(['#e4e7eb', '#343a46']),
    outline: 'none',
  },
});

// Tab stays the browser's, so the keyboard can leave the editor.
export const editing = [
  history(),
  indentOnInput(),
  bracketMatching(),
  keymap.of([...defaultKeymap, ...historyKeymap]),
  typeOverSelection,
  look,
];
