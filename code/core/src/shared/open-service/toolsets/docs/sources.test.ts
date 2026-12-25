import { describe, expect, it } from 'vitest';
import { formatRequiresOwnMcpNotice, getSourceMcpEndpoint } from './sources.ts';

describe('getSourceMcpEndpoint', () => {
  it.each([
    ['https://example.com', 'https://example.com/mcp'],
    ['https://example.com/storybook/', 'https://example.com/storybook/mcp'],
    ['https://example.com/storybook/?foo=bar#section', 'https://example.com/storybook/mcp'],
  ])('returns the source-specific MCP endpoint for %s', (url, expected) => {
    expect(getSourceMcpEndpoint({ id: 'remote', title: 'Remote', url })).toBe(expected);
  });
});

describe('formatRequiresOwnMcpNotice', () => {
  const source = { id: 'design-system', title: 'Design System' };

  it('routes the agent to the MCP server of the private Storybook, or to the user to connect it', () => {
    expect(formatRequiresOwnMcpNotice(source, 'https://ds.example.com/mcp')).toMatchInlineSnapshot(`
      "# Design System
      id: design-system

      This Storybook is private, so its components are not listed here. Only its own MCP server lists them:
      https://ds.example.com/mcp

      With that MCP server in your tools (named \`design-system\`, unless the user chose another name): call its \`docs-list\` and \`docs-show\` tools for these components.
      Without it: do not add a component or a native element that this Storybook could have, because you cannot see which components exist already. End your turn and ask the user to add that URL to this agent as an MCP server named \`design-system\`, to sign in when asked, and to start a new session. Go on without these components only after the user says so."
    `);
  });

  it('leaves the heading to a listing that prints its own', () => {
    expect(
      formatRequiresOwnMcpNotice(source, 'https://ds.example.com/mcp', { includeHeader: false })
    ).not.toContain('# Design System');
  });
});
