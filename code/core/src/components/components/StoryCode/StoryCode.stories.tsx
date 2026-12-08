import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { AlertIcon } from '@storybook/icons';

import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { ThemeProvider, convert, themes } from 'storybook/theming/emotion';

import { Button } from '../Button/Button.tsx';
import { StoryCode } from './StoryCode.tsx';

const jsx = `<ToggleGroup aria-label="Align" defaultValue={['center']}>
  <ToggleGroupItem value="left">Left</ToggleGroupItem>
  <ToggleGroupItem value="center">Center</ToggleGroupItem>
  <ToggleGroupItem value="right">Right</ToggleGroupItem>
</ToggleGroup>`;

// The editor has taken the place of the plain code once its content is in the page.
const editorOf = (canvasElement: HTMLElement) =>
  waitFor(() => {
    const content = canvasElement.querySelector<HTMLElement>('.cm-content');
    if (!content) {
      throw new Error('The editor has not loaded');
    }
    return content;
  });

/**
 * A story's code as it stands under the story on a docs page and in the Controls panel: only how
 * the story is drawn, in a read-only CodeMirror editor.
 */
const meta = {
  component: StoryCode,
  args: { code: jsx },
} satisfies Meta<typeof StoryCode>;

export default meta;
type Story = StoryObj<typeof meta>;

export const JSX: Story = {
  play: async ({ canvas, canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await expect(editor).toHaveTextContent('<ToggleGroupItem value="left">Left</ToggleGroupItem>');
    await expect(editor).toHaveAttribute('contenteditable', 'false');
    await expect(canvasElement.querySelector('.cm-gutters')).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Copy code' })).toBeVisible();
  },
};

/**
 * The code that stands there before the editor has loaded has the colours of the editor: both read
 * the kinds of the code with the same parser and the same highlighter.
 */
export const EditorDrawsTheKindsOfTheCodeBeforeIt: Story = {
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

/** A story that is not one piece of JSX is drawn by its function. */
export const Function: Story = {
  args: {
    code: `() => {
  const [value, setValue] = useState('center');
  return <ToggleGroup value={[value]} onValueChange={([next]) => setValue(next)} />;
}`,
  },
};

/** The code is as tall as it is, and a line that does not fit goes on on the next one. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const editor = await editorOf(canvasElement);
    await expect(editor.scrollWidth).toBeLessThanOrEqual(editor.clientWidth);
    const scroller = canvasElement.querySelector<HTMLElement>('.cm-scroller')!;
    await expect(scroller.scrollHeight).toBeLessThanOrEqual(scroller.clientHeight);
  },
};

export const WithTools: Story = {
  args: {
    tools: (
      <Button ariaLabel="Incomplete code snippet" variant="ghost" size="small" padding="small">
        <AlertIcon />
      </Button>
    ),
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
