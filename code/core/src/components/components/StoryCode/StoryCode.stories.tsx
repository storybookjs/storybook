import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import type { StoryCodeError } from 'storybook/internal/core-events';
import type { StrictArgTypes } from 'storybook/internal/types';

import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { ThemeProvider, convert, themes } from 'storybook/theming/emotion';

import type { CodeElement } from '../../../code-element/index.ts';
import { Button } from '../Button/Button.tsx';
import { StoryCode } from './StoryCode.tsx';

const jsx = `<ToggleGroup aria-label="Align" defaultValue={['center']}>
  <ToggleGroupItem value="left">Left</ToggleGroupItem>
  <ToggleGroupItem value="center">Center</ToggleGroupItem>
  <ToggleGroupItem value="right">Right</ToggleGroupItem>
</ToggleGroup>`;

// The code that stands there before the editor, which someone can put the focus in.
const shownOf = (canvasElement: HTMLElement) =>
  canvasElement.querySelector<HTMLElement>('pre[role="textbox"]')!;

// Someone clicks in the code, which puts the focus in it as a click does, and the editor has taken
// the place of the plain code once its content is in the page.
const editorOf = (canvasElement: HTMLElement) => {
  const shown = canvasElement.querySelector<HTMLElement>('pre[tabindex]');
  shown?.focus();
  shown?.click();
  return waitFor(() => {
    const content = canvasElement.querySelector<HTMLElement>('.cm-content');
    if (!content) {
      throw new Error('The editor has not loaded');
    }
    return content;
  });
};

/**
 * A story's code as it stands under the story on a docs page and in the Controls panel: only how
 * the story is drawn. Code that cannot be typed in loads no editor.
 */
const meta = {
  component: StoryCode,
  args: { code: jsx },
} satisfies Meta<typeof StoryCode>;

export default meta;
type Story = StoryObj<typeof meta>;

export const JSX: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByTestId('story-code')).toHaveTextContent(
      '<ToggleGroupItem value="left">Left</ToggleGroupItem>'
    );
    await expect(canvas.getByRole('button', { name: 'Copy code' })).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(canvasElement.querySelector('.cm-content')).toBeNull();
  },
};

// Where `word` stands in the code that stands there before the editor: its text, and a point on its
// first letter.
const wordIn = (shown: HTMLElement, word: string) => {
  const walker = document.createTreeWalker(shown, NodeFilter.SHOW_TEXT);
  let text = walker.nextNode() as Text;
  while (!text.data.includes(word)) {
    text = walker.nextNode() as Text;
  }
  const start = text.data.indexOf(word);
  const letter = document.createRange();
  letter.setStart(text, start);
  letter.setEnd(text, start + 1);
  const { left, top, height } = letter.getBoundingClientRect();
  return { text, start, point: { clientX: left + 1, clientY: top + height / 2, bubbles: true } };
};

/**
 * Code to type in is drawn as the code that cannot be until someone clicks in it, so a page nobody
 * types on loads nothing of the editor, and text selected and copied stays selected. It says what it
 * holds meanwhile, as the editor does. The editor then has the focus, with the caret where the
 * click put it.
 */
export const LoadsTheEditorForSomeoneWhoTypes: Story = {
  args: { onChange: fn(), onCaret: fn() },
  play: async ({ args, canvasElement }) => {
    const shown = shownOf(canvasElement);
    await waitFor(() => expect(shown.querySelector('[class^="sb-code-"]')).not.toBeNull());
    const { text, start, point } = wordIn(shown, 'Center');
    const selection = document.getSelection()!;

    selection.setBaseAndExtent(text, start, text, start + 'Center'.length);
    shown.dispatchEvent(new MouseEvent('click', point));
    for (const key of ['Meta', 'Control', 'c']) {
      shown.dispatchEvent(
        new KeyboardEvent('keydown', { key, metaKey: true, bubbles: true, cancelable: true })
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(canvasElement.querySelector('.cm-content')).toBeNull();
    await expect(selection.toString()).toBe('Center');
    await expect(args.onCaret).toHaveBeenCalledWith(jsx, undefined);

    // A click puts the focus in the code, and the caret where it points.
    selection.collapse(text, start);
    shown.focus();
    shown.dispatchEvent(new MouseEvent('click', point));
    const editor = await waitFor(() => {
      const content = canvasElement.querySelector<HTMLElement>('.cm-content');
      expect(content).not.toBeNull();
      return content!;
    });
    await waitFor(() => expect(editor).toHaveFocus());
    await waitFor(() =>
      expect(args.onCaret).toHaveBeenCalledWith(jsx, jsx.indexOf('Center</ToggleGroupItem>'))
    );
  },
};

/**
 * A tap puts the focus at once in something that can be typed in, as a phone opens its keyboard
 * only for that, and the editor then takes the focus with what was typed meanwhile, at the place of
 * the tap: a tap selects nothing in text that cannot be edited.
 */
export const OpensTheKeyboardAtATap: Story = {
  args: { onChange: fn() },
  play: async ({ canvasElement }) => {
    const shown = shownOf(canvasElement);
    const { point } = wordIn(shown, 'Center');

    shown.dispatchEvent(new PointerEvent('pointerdown', { ...point, pointerType: 'touch' }));
    shown.dispatchEvent(new MouseEvent('click', point));
    const typedIn = document.activeElement as HTMLElement;
    await expect(typedIn.tagName === 'TEXTAREA' || typedIn.isContentEditable).toBe(true);
    await userEvent.keyboard('x');

    // A click now would move the caret: the editor comes by itself.
    const editor = await waitFor(() => {
      const content = canvasElement.querySelector<HTMLElement>('.cm-content');
      expect(content).not.toBeNull();
      return content!;
    });
    await waitFor(() => expect(editor).toHaveFocus());
    await waitFor(() => expect(editor.innerText).toContain('>xCenter</ToggleGroupItem>'));
    await expect(canvasElement.querySelector('textarea')).toBeNull();
  },
};

/**
 * Until its editor is there, code to type in says what it holds whenever that changes, as its
 * editor does: the controls of a story read the code from there.
 */
export const SaysWhatItHoldsBeforeItsEditor: Story = {
  args: { onChange: fn(), onCaret: fn() },
  render: function Render(args) {
    const [code, setCode] = React.useState(args.code);
    return (
      <>
        <StoryCode {...args} code={code} />
        <button onClick={() => setCode('<Button />')}>Change the code</button>
      </>
    );
  },
  play: async ({ args, canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Change the code' }));
    await waitFor(() => expect(args.onCaret).toHaveBeenLastCalledWith('<Button />', undefined));
    await expect(canvasElement.querySelector('.cm-content')).toBeNull();
  },
};

// The characters of the code that can be seen under the tools: a character the code scrolled out
// of its box is not seen.
const charactersUnderTools = (canvasElement: HTMLElement) => {
  const tools = canvasElement.querySelector('[aria-label="Code tools"]')!.getBoundingClientRect();
  const code = canvasElement.querySelector('pre, .cm-content')!;
  const seen = (code.closest('.cm-scroller') ?? code).getBoundingClientRect();
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  let under = '';
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    for (let at = 0; at < text.data.length; at++) {
      const letter = document.createRange();
      letter.setStart(text, at);
      letter.setEnd(text, at + 1);
      const box = letter.getBoundingClientRect();
      const left = Math.max(box.left, seen.left);
      const right = Math.min(box.right, seen.right);
      const overlaps =
        right > tools.left &&
        left < tools.right &&
        left < right &&
        box.bottom > tools.top &&
        box.top < tools.bottom;
      under += overlaps ? text.data[at].trim() : '';
    }
  }
  return under;
};

/**
 * The tools stand over the code's top-right corner and never over its text: its first line ends
 * before them, as code to type in and as its editor, as a phone shows it.
 */
export const ToolsNeverCoverTheCode: Story = {
  args: {
    code: '<Card className="w-full max-w-sm mx-auto">\n  <CardHeader />\n</Card>',
    onChange: fn(),
  },
  decorators: [(Story) => <div style={{ width: 320 }}>{Story()}</div>],
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[class^="sb-code-"]')).not.toBeNull());
    await expect(charactersUnderTools(canvasElement)).toBe('');

    await editorOf(canvasElement);
    await expect(charactersUnderTools(canvasElement)).toBe('');
  },
};

/** The code starts at the top, however long its first line: nothing stands above it. */
export const AtTheTop: Story = {
  args: ToolsNeverCoverTheCode.args,
  decorators: ToolsNeverCoverTheCode.decorators,
  play: async ({ canvasElement }) => {
    const shown = canvasElement.querySelector('pre')!;
    await expect(getComputedStyle(shown).paddingTop).toBe('16px');
  },
};

/** Code without tools has all of the width of its place. */
export const WithoutTools: Story = {
  args: { ...ToolsNeverCoverTheCode.args, copyable: false },
  decorators: ToolsNeverCoverTheCode.decorators,
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelector('pre')!.offsetWidth).toBe(320);
    await expect(canvas.queryByRole('group', { name: 'Code tools' })).toBeNull();
  },
};

/** A first line typed so long it would reach under the tools scrolls beside them. */
export const TypedUnderTheTools: Story = {
  args: { code: '<Card>\n  <CardHeader />\n</Card>', onChange: fn() },
  decorators: [(Story) => <div style={{ width: 320 }}>{Story()}</div>],
  play: async ({ canvasElement }) => {
    await editorOf(canvasElement);
    await userEvent.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{End}{ArrowLeft}');
    await userEvent.keyboard(' aria-describedby-is-long-enough-to-reach');
    await waitFor(() => expect(canvasElement.querySelector('.cm-line')).toHaveTextContent('reach'));
    await expect(charactersUnderTools(canvasElement)).toBe('');
  },
};

/**
 * The code that stands there before the editor has loaded has the colours of the editor: both read
 * the kinds of the code with the same parser and the same highlighter.
 */
export const EditorDrawsTheKindsOfTheCodeBeforeIt: Story = {
  args: { onChange: fn() },
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    const [{ highlightLines }, { parser }] = await Promise.all([
      import('./highlight.ts'),
      import('@lezer/javascript'),
    ]);
    const before = highlightLines(parser.configure({ dialect: 'jsx ts' }), jsx).map((line) =>
      line.filter((piece) => piece.kind).map((piece) => `${piece.kind}: ${piece.text}`)
    );
    const drawn = Array.from(editor.querySelectorAll('.cm-line'), (line) =>
      Array.from(line.querySelectorAll('span'), (span) => `${span.className}: ${span.textContent}`)
    );

    await expect(drawn).toEqual(before);
    await expect(drawn[0]).toEqual([
      'sb-code-definition: ToggleGroup',
      'sb-code-property: aria-label',
      'sb-code-string: "Align"',
      'sb-code-property: defaultValue',
      "sb-code-string: 'center'",
    ]);
  },
};

export const Dark: Story = {
  decorators: [
    (Story) => (
      <ThemeProvider theme={convert(themes.dark)}>
        <Story />
      </ThemeProvider>
    ),
  ],
};

export const VueTemplate: Story = {
  args: {
    language: 'html',
    code: `<MyButton :label="label" size="large" @click="onClick">
  <template #icon>
    <StarIcon />
  </template>
</MyButton>`,
  },
};

export const AngularTemplate: Story = {
  args: {
    language: 'html',
    code: `<app-button [label]="'Go'" (pressed)="pressed($event)"></app-button>`,
  },
};

export const HTML: Story = {
  args: {
    language: 'html',
    code: `<button type="button" class="storybook-button storybook-button--primary">
  Button
</button>`,
  },
};

/** Where the code fits, it is shown as it is written, also in a place narrower than a page. */
export const WideWhereItFits: Story = {
  args: {
    code: `<ToggleGroup aria-label="Align" defaultValue={['center']}>
  <ToggleGroupItem value="left">Left</ToggleGroupItem>
</ToggleGroup>`,
    narrow: `<ToggleGroup
  aria-label="Align"
  defaultValue={['center']}
>
  <ToggleGroupItem value="left">
    Left
  </ToggleGroupItem>
</ToggleGroup>`,
  },
  decorators: [(Story) => <div style={{ width: 570 }}>{Story()}</div>],
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('textbox')).toHaveProperty('innerText', args.code);
  },
};

// An Angular template, as Prettier writes it 80 and 30 columns wide: its widest line is 71
// columns, and its narrow form's 20, where a style breaks into a line a declaration.
const angular = `<div style="display: flex; padding: 4px 8px"><span>Save it</span></div>`;
const angularNarrow = `<div
  style="
    display: flex;
    padding: 4px 8px
  "
>
  <span>
    Save it
  </span>
</div>`;

/**
 * Where the code does not fit its place and its narrow form is narrower, the narrow form is shown,
 * however much narrower it is: a phone's Controls panel, about 46 columns wide, shows a 71-column
 * template in its 20-column form.
 */
export const NarrowWhereTheWideDoesNotFit: Story = {
  args: { code: angular, narrow: angularNarrow, language: 'html' },
  decorators: [(Story) => <div style={{ width: 390 }}>{Story()}</div>],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox')).toHaveProperty('innerText', angularNarrow);
  },
};

/** A story that is not one piece of JSX is drawn by its function. */
export const Function: Story = {
  args: {
    code: `() => {
  const [value, setValue] = useState('center');
  return <ToggleGroup value={[value]} onValueChange={([next]) => setValue(next)} />;
}`,
  },
};

const narrow = `<ToggleGroup
  aria-label="Align"
  defaultValue={['center']}
>
  <ToggleGroupItem value="left">
    Left
  </ToggleGroupItem>
</ToggleGroup>`;

/**
 * Where the code would scroll sideways and its `narrow` form scrolls less, the narrow form is
 * shown, and the code is copied as it is written where there is room for it. The code is as tall
 * as it is.
 */
export const Narrow: Story = {
  args: {
    code: `<ToggleGroup aria-label="Align" defaultValue={['center']}>
  <ToggleGroupItem value="left">Left</ToggleGroupItem>
</ToggleGroup>`,
    narrow,
    onChange: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    const writeText = fn(async (_text: string) => {}).mockName('clipboard.writeText');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    return () => {
      delete (navigator as { clipboard?: unknown }).clipboard;
    };
  },
  play: async ({ args, canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await expect(editor.innerText).toBe(narrow);
    const scroller = canvasElement.querySelector<HTMLElement>('.cm-scroller')!;
    await expect(scroller.scrollHeight).toBeLessThanOrEqual(scroller.clientHeight);

    await userEvent.click(canvas.getByRole('button', { name: 'Copy code' }));
    await expect(await canvas.findByRole('button', { name: 'Copied' })).toBeVisible();
    await expect(navigator.clipboard.writeText).toHaveBeenCalledWith(args.code);
  },
};

// The code's own type, so `ch` is as wide as a character of the code.
const mono = convert(themes.light).typography.fonts.mono;

const unbroken = `<Accordion>
  <AccordionItem value="shipping">
    What are your shipping options?
  </AccordionItem>
  <AccordionItem value="returns" className="aaaaaaaaaaaaaa bb">
    xx aaaaaaaaaaaaaaaaa bbb cccc ddddd eeeeee fffffff
  </AccordionItem>
</Accordion>
\ta\tb`;

/**
 * Where no form of the code fits its place, as on a phone, where Prettier keeps an element with
 * one attribute on one line, a line that is too long wraps, hanging under its indent, before the
 * editor and in it alike. Nothing runs out of the place sideways. The place is 24 columns wide.
 */
export const WrapsWhereNoFormFits: Story = {
  args: { code: unbroken, onChange: fn() },
  decorators: [
    (Story) => (
      <div style={{ width: 'calc(24ch + 32px)', fontFamily: mono, fontSize: 13 }}>{Story()}</div>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    const code = canvas.getByRole('textbox');
    await expect(code.scrollWidth).toBeLessThanOrEqual(code.clientWidth);
    const rows = (lines: Element[]) =>
      lines.map((line) => Math.round(line.getBoundingClientRect().height / 22));
    const drawn = rows([...code.children]);
    // An element with one attribute, and a word that ends where the row ends.
    await expect(drawn).toEqual([1, 2, 2, 1, 4, 4, 1, 1, 1]);

    const editor = await editorOf(canvasElement);
    await expect(editor.innerText).toBe(unbroken);
    const scroller = canvasElement.querySelector<HTMLElement>('.cm-scroller')!;
    await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
    await expect(rows([...editor.querySelectorAll('.cm-line')])).toEqual(drawn);
  },
};

export const Copies: Story = {
  beforeEach: () => {
    const writeText = fn(async (_text: string) => {}).mockName('clipboard.writeText');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    // The property the story defines goes, and the browser's own, on the prototype, is back.
    return () => {
      delete (navigator as { clipboard?: unknown }).clipboard;
    };
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Copy code' }));
    await expect(await canvas.findByRole('button', { name: 'Copied' })).toBeVisible();
    await expect(navigator.clipboard.writeText).toHaveBeenCalledWith(jsx);
  },
};

/** The editor follows the code it is given, as when a control changes an arg. */
export const FollowsItsCode: Story = {
  args: { onChange: fn() },
  render: function Render(args) {
    const [label, setLabel] = React.useState('Left');
    return (
      <>
        <Button ariaLabel={false} onClick={() => setLabel('Start')}>
          Change the label
        </Button>
        <StoryCode {...args} code={`<ToggleGroupItem value="left">${label}</ToggleGroupItem>`} />
      </>
    );
  },
  play: async ({ canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await expect(editor).toHaveTextContent('>Left<');
    await userEvent.click(canvas.getByRole('button', { name: 'Change the label' }));
    await waitFor(() => expect(editor).toHaveTextContent('>Start<'));
    await expect(canvasElement.querySelector('.cm-content')).toBe(editor);
  },
};

/**
 * With an `onChange` the code is an editor to type in. `onChange` hears the code once the keys are
 * still, not at every key.
 */
export const Editable: Story = {
  args: { code: '<Button />', onChange: fn() },
  play: async ({ args, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await expect(editor).toHaveAttribute('contenteditable', 'true');

    await userEvent.type(editor, '/* typed */ ');

    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith('/* typed */ <Button />'));
    await expect(args.onChange).toHaveBeenCalledTimes(1);
  },
};

/**
 * As a docs page and a story page hold it: what is typed takes the place of the code, and the
 * button that resets it stands in the code's corner for as long as the code is typed.
 */
export const TypedAndReset: Story = {
  args: { code: '<Button />' },
  render: function Render(args) {
    const [typed, setTyped] = React.useState<string>();
    return (
      <StoryCode
        {...args}
        code={typed ?? args.code}
        onChange={setTyped}
        onReset={typed === undefined ? undefined : () => setTyped(undefined)}
      />
    );
  },
  play: async ({ canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Reset code' })).not.toBeInTheDocument();

    await userEvent.type(editor, '/* typed */ ');
    await userEvent.click(await canvas.findByRole('button', { name: 'Reset code' }));

    await waitFor(() => expect(editor).toHaveTextContent(/^<Button \/>$/));
    await expect(canvas.queryByRole('button', { name: 'Reset code' })).not.toBeInTheDocument();
    await expect(canvasElement.querySelector('.cm-content')).toBe(editor);
  },
};

/** Code that is typed in can be emptied: the editor and its tools stay. */
export const Emptied: Story = {
  ...TypedAndReset,
  play: async ({ canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);

    await userEvent.click(editor);
    getSelection()!.selectAllChildren(editor);
    // The editor hears of a selection a moment after it is made.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await userEvent.keyboard('{Backspace}');
    await waitFor(() => expect(editor).toHaveTextContent(/^$/));
    await userEvent.click(await canvas.findByRole('button', { name: 'Reset code' }));

    await waitFor(() => expect(editor).toHaveTextContent(/^<Button \/>$/));
    await expect(canvasElement.querySelector('.cm-content')).toBe(editor);
  },
};

/**
 * Code that changes elsewhere, as by a reset of the story's controls, wins over keys that were
 * still to be given on, and code that can no longer be typed in is the code it is given, without
 * the editor.
 */
export const FollowsCodeFromElsewhereWhileTyping: Story = {
  args: { code: '<Button />', onChange: fn() },
  render: function Render(args) {
    const [code, setCode] = React.useState(args.code);
    const [locked, setLocked] = React.useState(false);
    return (
      <>
        <Button ariaLabel={false} onClick={() => setCode('<Button primary />')}>
          Change the code
        </Button>
        <Button ariaLabel={false} onClick={() => setLocked(true)}>
          Lock the code
        </Button>
        <StoryCode {...args} code={code} onChange={locked ? undefined : args.onChange} />
      </>
    );
  },
  play: async ({ args, canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);

    await userEvent.type(editor, '/* typed */ ');
    await userEvent.click(canvas.getByRole('button', { name: 'Change the code' }));
    await waitFor(() => expect(editor).toHaveTextContent(/^<Button primary \/>$/));
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(args.onChange).not.toHaveBeenCalled();

    await userEvent.type(editor, '/* typed */ ');
    await userEvent.click(canvas.getByRole('button', { name: 'Lock the code' }));
    await waitFor(() => expect(canvasElement.querySelector('.cm-content')).toBeNull());
    await expect(canvas.getByTestId('story-code')).toHaveTextContent(/^<Button primary \/>$/);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

/**
 * Code that changed elsewhere, as by a control, is a step of the editor's history: undo in the
 * editor takes it back, and gives the code that is there again.
 */
export const UndoesCodeFromElsewhere: Story = {
  args: { code: '<Button />', onChange: fn() },
  render: function Render(args) {
    const [code, setCode] = React.useState(args.code);
    return (
      <>
        <Button ariaLabel={false} onClick={() => setCode('<Button primary />')}>
          Change the code
        </Button>
        <StoryCode {...args} code={code} />
      </>
    );
  },
  play: async ({ args, canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    // The history loads with the first focus.
    await userEvent.click(editor);
    await new Promise((resolve) => setTimeout(resolve, 400));

    await userEvent.click(canvas.getByRole('button', { name: 'Change the code' }));
    await waitFor(() => expect(editor).toHaveTextContent(/^<Button primary \/>$/));

    await userEvent.click(editor);
    const mod = /Mac/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await expect(editor).toHaveTextContent(/^<Button \/>$/);
    await waitFor(() => expect(args.onChange).toHaveBeenLastCalledWith('<Button />'));
  },
};

/**
 * Code is typed or pasted into the editor, never dropped: a drag can start in a page that frames
 * Storybook, and what is typed here is run.
 */
export const RefusesDroppedText: Story = {
  args: { code: '<Button />', onChange: fn() },
  play: async ({ args, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    const { x, y } = editor.getBoundingClientRect();
    const dataTransfer = new DataTransfer();
    dataTransfer.setData('text/plain', '<Dropped />');

    const drop = new DragEvent('drop', {
      dataTransfer,
      bubbles: true,
      cancelable: true,
      clientX: x + 20,
      clientY: y + 20,
    });
    editor.dispatchEvent(drop);
    await new Promise((resolve) => setTimeout(resolve, 400));

    await expect(drop.defaultPrevented).toBe(true);
    await expect(editor).toHaveTextContent(/^<Button \/>$/);
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

/** Why the code as it was typed does not draw the story stands under it, without a line for one. */
export const WithError: Story = {
  args: {
    code: '<Button label= />',
    onChange: fn(),
    onReset: fn(),
    error: { compiles: false, line: 1 },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(/^This does not compile\.$/);
  },
};

/** Under code of more than one line stands the line its renderer says it does not compile on. */
export const SaysTheLineTheRendererNames: Story = {
  args: { code: '<div>\n  <Button label= />\n</div>', error: { compiles: false, line: 2 } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This does not compile: see line 2.'
    );
  },
};

/** Code of more than one line that its editor cannot read says on which line it does not compile. */
export const SaysTheLineThatDoesNotCompile: Story = {
  args: { code: '<div>\n  <Button label= />\n</div>' },
  render: function Render(args) {
    const [error, setError] = React.useState<StoryCodeError>();
    return <StoryCode {...args} onChange={() => setError({ compiles: false })} error={error} />;
  },
  play: async ({ canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    const line = editor.querySelectorAll('.cm-line')[2]!;
    await userEvent.click(line);
    getSelection()!.collapse(line, line.childNodes.length);
    await userEvent.keyboard(' ');

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This does not compile: see line 2.'
    );
  },
};

const languages = {
  bash: 'npx storybook@latest init # set up',
  json: '{ "name": "storybook", "private": true }',
  yaml: 'name: storybook # the name',
  css: '.button { color: red; }',
  md: '# Install\n\nRun `npx storybook`.',
};

/** The code of each language `<Source>` shows is coloured. */
export const OtherLanguages: Story = {
  render: () => (
    <>
      {Object.entries(languages).map(([language, code]) => (
        <StoryCode key={language} code={code} language={language} ariaLabel={language} />
      ))}
    </>
  ),
  play: async ({ canvas }) => {
    for (const language of Object.keys(languages)) {
      const code = canvas.getByRole('textbox', { name: language });
      await waitFor(() => expect(code.querySelector('[class^="sb-code-"]')).not.toBeNull());
    }
  },
};

/**
 * An element closed by another name than it was opened with does not compile, though Sucrase would
 * draw it as it was opened: it is said under the code, and not given on.
 */
export const SaysATagClosedByAnotherName: Story = {
  args: { code: '<div>\n  <Button />\n</div>', onChange: fn() },
  play: async ({ args, canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    const line = editor.querySelectorAll('.cm-line')[2]!;
    await userEvent.click(line);
    getSelection()!.collapse(line, line.childNodes.length);
    await userEvent.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}dvi>');

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This does not compile: see line 3.'
    );
    await expect(args.onChange).not.toHaveBeenCalled();

    await userEvent.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}div>');

    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith(args.code));
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};

/** What is missing at the end of a line is said on that line, not on the line where it shows. */
export const SaysTheLineOfWhatIsMissing: Story = {
  args: { code: '<div>\n  <Button>\n    <ArrowUpIcon />\n  </Button>\n</div>' },
  render: function Render(args) {
    const [error, setError] = React.useState<StoryCodeError>();
    return <StoryCode {...args} onChange={() => setError({ compiles: false })} error={error} />;
  },
  play: async ({ canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    const line = editor.querySelectorAll('.cm-line')[2]!;
    await userEvent.click(line);
    getSelection()!.collapse(line, line.childNodes.length);
    await userEvent.keyboard('{Backspace}{Backspace}{Backspace}');

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'This does not compile: see line 3.'
    );
  },
};

const buttonProps = {
  label: { name: 'label', type: { name: 'string', required: true } },
  variant: {
    name: 'variant',
    description: 'How much the button stands out.',
    type: { name: 'enum', value: ['primary', 'secondary', null] },
    table: { type: { summary: '"primary" | "secondary" | null' } },
  },
  disabled: { name: 'disabled', type: { name: 'boolean' } },
  onClick: { name: 'onClick', type: { name: 'function' } },
} satisfies StrictArgTypes;

const offered = () =>
  Array.from(
    document.querySelectorAll('.cm-tooltip-autocomplete [role="option"]'),
    (option) => option.querySelector('.cm-completionLabel')?.textContent
  );

// The editor hears of a caret that is set from outside a moment after it is set.
const caretAtTheEnd = async (editor: HTMLElement) => {
  await userEvent.click(editor);
  getSelection()!.selectAllChildren(editor);
  getSelection()!.collapseToEnd();
  await new Promise((resolve) => setTimeout(resolve, 100));
};

// CodeMirror takes no key for a list in the first moment after it opened.
const offers = async (labels: string[]) => {
  await waitFor(() => expect(offered()).toEqual(labels));
  await new Promise((resolve) => setTimeout(resolve, 100));
};

/**
 * With `components` the editor offers what the code can name where it is typed: the components
 * after `<`, the props a tag does not write yet inside it, and between the quotes of a prop that
 * lists its values, those values. A prop is put in as it is most often written. Nothing is asked
 * of `components` before a key is typed.
 */
export const OffersTagsPropsAndValues: Story = {
  args: {
    code: '',
    onChange: fn(),
    components: {
      names: fn(async () => ['Button', 'Card']),
      props: fn(async ({ name }: CodeElement) => (name === 'Button' ? buttonProps : undefined)),
    },
  },
  play: async ({ args, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await userEvent.click(editor);
    await expect(args.components!.names).not.toHaveBeenCalled();

    await userEvent.keyboard('<');
    await offers(['Button', 'Card']);
    await userEvent.keyboard('Bu{Enter}');
    await expect(editor).toHaveTextContent(/^<Button$/);

    await userEvent.keyboard(' ');
    await offers(['label', 'disabled', 'onClick', 'variant']);
    await userEvent.keyboard('var{Enter}');
    await offers(['primary', 'secondary']);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(editor).toHaveTextContent(/^<Button variant="secondary"$/);

    await userEvent.keyboard('{End} ');
    await offers(['label', 'disabled', 'onClick']);
    await userEvent.keyboard('dis{Enter} ');
    await offers(['label', 'onClick']);
    await userEvent.keyboard('on{Enter}');
    await expect(editor).toHaveTextContent(/^<Button variant="secondary" disabled onClick=\{\}$/);
    await waitFor(() =>
      expect(args.onChange).toHaveBeenLastCalledWith(
        '<Button variant="secondary" disabled onClick={}'
      )
    );
  },
};

/**
 * Ctrl+Space asks for the list, also in an editor nothing was typed in yet, and again once it was
 * closed. Nothing is offered where the code holds an expression.
 */
export const OffersWhenAsked: Story = {
  args: { ...OffersTagsPropsAndValues.args, code: '<' },
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await caretAtTheEnd(editor);
    await userEvent.keyboard('{Control>} {/Control}');
    await offers(['Button', 'Card']);
    await userEvent.keyboard('{Enter} ');
    await offers(['label', 'disabled', 'onClick', 'variant']);
    await userEvent.keyboard('{Escape}');
    await expect(offered()).toEqual([]);

    await userEvent.keyboard('{Control>} {/Control}');
    await offers(['label', 'disabled', 'onClick', 'variant']);

    await userEvent.keyboard('{Escape}onClick={{{Control>} {/Control}');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(editor).toHaveTextContent(/^<Button onClick=\{$/);
    await expect(offered()).toEqual([]);
  },
};

/** A key that types no character, such as Enter or a paste, opens no list. */
export const OffersNothingAtAKeyThatTypesNoCharacter: Story = {
  args: { ...OffersTagsPropsAndValues.args, code: '<Button ' },
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    // Also an Enter pressed in the moment after the focus, which waits for the keys to load.
    const mac = /Mac/.test(navigator.platform);
    editor.focus();
    for (const key of [{ key: 'End', ctrlKey: !mac, metaKey: mac }, { key: 'Enter' }]) {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', { ...key, bubbles: true, cancelable: true })
      );
    }
    await waitFor(() => expect(editor.innerText).toMatch(/^<Button \n\s*$/));
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(offered()).toEqual([]);

    await userEvent.keyboard('{Enter}');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(offered()).toEqual([]);

    await userEvent.keyboard('d');
    await offers(['disabled']);
  },
};

/**
 * Keys pressed after the focus, before the editor is there, act as every later key does: the
 * browser would move the caret by what is drawn of the code, and type without the editor's keys.
 */
export const KeysWhileItLoads: Story = {
  args: { code: '<Card>\n  <Button />\n</Card>', onChange: fn() },
  play: async ({ canvasElement }) => {
    const shown = shownOf(canvasElement);
    const mac = /Mac/.test(navigator.platform);
    const press = (key: string, mod = false) =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', {
          key,
          ctrlKey: mod && !mac,
          metaKey: mod && mac,
          bubbles: true,
          cancelable: true,
        })
      );
    shown.focus();
    press('End', true);
    press('Enter');
    press('x');
    const editor = await editorOf(canvasElement);
    await waitFor(() => expect(editor.innerText).toBe('<Card>\n  <Button />\n</Card>\nx'));
  },
};

/**
 * Text put in while the editor loads waits behind the keys pressed before it: a paste and a
 * character AltGr gives before the editor is there.
 */
export const TextWhileItLoads: Story = {
  args: { code: '<Card />', onChange: fn() },
  play: async ({ canvasElement }) => {
    const shown = shownOf(canvasElement);
    const mac = /Mac/.test(navigator.platform);
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', '<Button />');
    const init = { bubbles: true, cancelable: true };
    shown.focus();
    for (const event of [
      new KeyboardEvent('keydown', { ...init, key: 'a', ctrlKey: !mac, metaKey: mac }),
      new ClipboardEvent('paste', { ...init, clipboardData }),
      new KeyboardEvent('keydown', { ...init, key: '{', ctrlKey: true, altKey: true }),
    ]) {
      document.activeElement!.dispatchEvent(event);
    }
    const editor = await editorOf(canvasElement);
    await waitFor(() => expect(editor.innerText).toBe('<Button />{'));
  },
};

/** Once the editor has the focus, JSX is read as CodeMirror's own language: Mod-/ comments a line out. */
export const CommentsOutALine: Story = {
  args: { code: '<Card>\n  <Button />\n</Card>', onChange: fn() },
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await userEvent.click(editor);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await userEvent.keyboard('{ArrowDown}');
    await new Promise((resolve) => setTimeout(resolve, 400));
    const mod = /Mac/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}/{/${mod}}`);
    await expect(editor).toHaveTextContent('{/* <Button /> */}');
  },
};

/**
 * Once the editor has the focus, a template is read as CodeMirror's HTML: a tag that is typed is
 * closed, also one in a dialect's own syntax, and Enter between two tags indents.
 */
export const ClosesATagOfATemplate: Story = {
  args: { language: 'html', code: '<my-card>\n</my-card>', onChange: fn() },
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await userEvent.click(editor);
    await userEvent.keyboard('{ArrowUp}{End}{Enter}<b @click="go(a > b)">');
    await waitFor(() =>
      expect(editor.innerText).toBe('<my-card>\n  <b @click="go(a > b)"></b>\n</my-card>')
    );
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(editor.innerText).toBe('<my-card>\n  <b @click="go(a > b)">\n    \n  </b>\n</my-card>')
    );
  },
};

/** `</` closes the tag it is in, at the indent of its opening tag, also a tag with a hyphen. */
export const ClosesATagOfATemplateAtItsIndent: Story = {
  args: { language: 'html', code: '<my-card>\n  Hi', onChange: fn() },
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await userEvent.click(editor);
    const mod = /Mac/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}{End}{/${mod}}{Enter}</`);
    await waitFor(() => expect(editor.innerText).toBe('<my-card>\n  Hi\n</my-card>'));
  },
};

const long = `<Menu>\n${Array.from({ length: 20 }, (_, i) => `  <MenuItem value="${i}">Item ${i}</MenuItem>`).join('\n')}\n</Menu>`;

/** Long code shows all of it, unless it has something right under it that must stay in view. */
export const Long: Story = {
  args: { code: long },
  play: async ({ canvas, canvasElement }) => {
    const shown = shownOf(canvasElement);
    await expect(shown.scrollHeight).toBe(shown.clientHeight);
    await expect(canvas.queryByRole('button', { name: 'Expand code' })).toBeNull();
  },
};

/**
 * Long code with the controls right under it shows its first lines and scrolls, and a button next
 * to Copy shows it whole, and folds it back. Code that fits has no such button.
 */
export const Collapsible: Story = {
  args: { code: long, collapsible: true, onChange: fn() },
  play: async ({ canvas, canvasElement }) => {
    const shown = shownOf(canvasElement);
    await expect(shown.clientHeight).toBe(16 + 6 * 22 + 16);
    await expect(shown.scrollHeight).toBeGreaterThan(shown.clientHeight);

    await userEvent.click(canvas.getByRole('button', { name: 'Expand code' }));
    await expect(shown.scrollHeight).toBe(shown.clientHeight);
    await userEvent.click(canvas.getByRole('button', { name: 'Collapse code' }));
    await expect(shown.clientHeight).toBe(16 + 6 * 22 + 16);
  },
};

/** Code that fits in the lines shown has no button to show it whole. */
export const CollapsibleThatFits: Story = {
  args: { collapsible: true },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Expand code' })).toBeNull();
  },
};

/** The editor takes the place of the code scrolled where the code was. */
export const KeepsItsScrollInTheEditor: Story = {
  args: Collapsible.args,
  play: async ({ canvasElement }) => {
    const shown = shownOf(canvasElement);
    shown.scrollTop = 200;
    const { point } = wordIn(shown, 'Item 12');
    shown.focus({ preventScroll: true });
    shown.dispatchEvent(new MouseEvent('click', point));
    const editor = await waitFor(() => {
      const content = canvasElement.querySelector<HTMLElement>('.cm-content');
      expect(content).not.toBeNull();
      return content!;
    });
    await waitFor(() => expect(canvasElement.querySelector('.cm-scroller')!.scrollTop).toBe(200));
    await userEvent.keyboard('x');
    await waitFor(() => expect(editor).toHaveTextContent('xItem 12'));
  },
};

/** Code that changes elsewhere, as a control writes it, keeps the caret in view of the editor. */
export const KeepsTheCaretInView: Story = {
  args: Collapsible.args,
  render: function Render(args) {
    const [code, setCode] = React.useState(args.code);
    return (
      <>
        <StoryCode {...args} code={code} />
        <button onClick={() => setCode(code.replace('<Menu>', `<Menu>${'\n  <hr />'.repeat(20)}`))}>
          Write above
        </button>
      </>
    );
  },
  play: async ({ canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    const mod = /Mac/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}{End}{/${mod}}`);
    await userEvent.click(canvas.getByRole('button', { name: 'Write above' }));
    await waitFor(() => expect(editor).toHaveTextContent('<hr />'));
    const scroller = canvasElement.querySelector('.cm-scroller')!.getBoundingClientRect();
    const caret = editor.querySelector('.cm-line:last-child')!.getBoundingClientRect();
    await expect(caret.top).toBeGreaterThanOrEqual(scroller.top);
    await expect(caret.bottom).toBeLessThanOrEqual(scroller.bottom);
  },
};

/** The tools stay over the code's corner, also with an error under it. */
export const ToolsOverTheCodeWithAnError: Story = {
  args: { code: '<Button />', onReset: fn(), error: { compiles: false } },
  play: async ({ canvas, canvasElement }) => {
    const code = shownOf(canvasElement).getBoundingClientRect();
    const tools = canvas.getByRole('group', { name: 'Code tools' }).getBoundingClientRect();
    await expect(tools.right).toBeLessThanOrEqual(code.right);
    await expect(tools.bottom).toBeLessThanOrEqual(code.bottom);
    await expect(charactersUnderTools(canvasElement)).toBe('');
  },
};

/** Tools never make one line of code taller. */
export const OneLineWithItsTools: Story = {
  args: { code: '<Button />', onReset: fn() },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('story-code').offsetHeight).toBe(16 + 22 + 16);
  },
};
