import { styled } from 'storybook/theming/emotion';

export const CODE_INSET = 16;
export const TOOL_SIZE = 28;
export const TOOLS_INSET = 12;
export const LINE_HEIGHT = 22;
// Longer code scrolls, so what stands under it, as a story's controls, stays in view. The code
// shows this many lines, under the room above them that the tools may take.
export const SHOWN_LINES = 8;

// The columns of the longest line of `code`, a tab as wide as it is drawn.
export const columns = (code: string) =>
  Math.max(...code.split('\n').map((line) => line.replaceAll('\t', '    ').length));

/**
 * Code whose first line, `first` columns long, would reach under `tools` tools in its corner starts
 * below them. The place the code stands in is the container, so this holds at every width, and
 * wherever the code scrolls to.
 */
export const belowTools = (first: number, tools: number) =>
  tools > 0
    ? {
        [`@container (max-width: calc(${first}ch + ${CODE_INSET + 2 * TOOLS_INSET + tools * TOOL_SIZE}px))`]:
          { '--sb-story-code-top': `${2 * TOOLS_INSET + TOOL_SIZE}px` },
      }
    : {};

/** At most `SHOWN_LINES` lines tall where the code is `capped`; longer code scrolls in it. */
export const shownLines = (capped: boolean) =>
  !capped
    ? {}
    : {
        maxHeight: `calc(var(--sb-story-code-top, ${CODE_INSET}px) + ${CODE_INSET + SHOWN_LINES * LINE_HEIGHT}px)`,
        overflowY: 'auto' as const,
      };

// Why the code as it was typed does not draw the story.
export const CodeError = styled.p(({ theme }) => ({
  margin: 0,
  padding: '8px 16px',
  borderTop: `1px solid ${theme.appBorderColor}`,
  color: theme.fgColor.negative,
  fontSize: 12,
  lineHeight: '18px',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}));
