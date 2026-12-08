import { history, historyKeymap, standardKeymap } from '@codemirror/commands';
import { EditorView, keymap } from '@codemirror/view';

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

// Tab stays the browser's, so the keyboard can leave the editor.
export const editing = [
  history(),
  keymap.of([...standardKeymap, ...historyKeymap]),
  typeOverSelection,
];
