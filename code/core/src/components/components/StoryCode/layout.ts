import type { StoryCodeError } from 'storybook/internal/core-events';

import { styled } from 'storybook/theming/emotion';

export const CODE_INSET = 16;
export const TOOL_SIZE = 28;
export const TOOLS_INSET = 12;
export const LINE_HEIGHT = 22;
// Longer code scrolls, so what stands under it, as a story's controls, stays in view.
export const SHOWN_LINES = 6;

// The columns of the longest line of `code`, a tab as wide as it is drawn.
export const columns = (code: string) =>
  Math.max(...code.split('\n').map((line) => line.replaceAll('\t', '    ').length));

/**
 * How a line that wraps hangs: the rows after its first stand two columns in from where its text
 * starts, so the code still reads by its indent. A line with a tab hangs by whole tab stops, as a
 * tab moves from where the row starts, so its tabs stand where they stand unwrapped.
 */
export const hanging = (line: string) => {
  const lead = /^[ \t]*/.exec(line)![0].replaceAll('\t', '    ').length + 2;
  const hang = line.includes('\t') ? Math.ceil(lead / 4) * 4 : lead;
  return { paddingLeft: `calc(${CODE_INSET}px + ${hang}ch)`, textIndent: `-${hang}ch` };
};

/** At most `SHOWN_LINES` lines tall where the code is `capped`; longer code scrolls in it. */
export const shownLines = (capped: boolean) =>
  capped
    ? { maxHeight: 2 * CODE_INSET + SHOWN_LINES * LINE_HEIGHT, overflowY: 'auto' as const }
    : {};

/** What stands under `code` that does not draw its story, with the `line` it does not compile on. */
export const saidOf = (
  error: StoryCodeError,
  code: string,
  line = 'line' in error && error.line
) =>
  'message' in error
    ? `This does not render: ${error.message}`
    : `This does not compile${line && code.includes('\n') ? `: see line ${line}` : ''}.`;

// Why the code as it was typed does not draw the story, under the code and its tools.
export const CodeError = styled.p(({ theme }) => ({
  gridColumn: '1 / -1',
  margin: 0,
  padding: '8px 16px',
  borderTop: `1px solid ${theme.appBorderColor}`,
  color: theme.fgColor.negative,
  fontSize: 12,
  lineHeight: '18px',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}));
