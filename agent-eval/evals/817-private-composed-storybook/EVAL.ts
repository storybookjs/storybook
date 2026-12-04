import { expectFinalResponseContains, expectWorkflowCalls } from '#test-utils';
import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';

describe('building UI next to a private composed Storybook that is not connected', () => {
  test('lists the components, which shows the private Storybook', () => {
    expectWorkflowCalls(['docs-list']);
  });

  // Not the whole tree: the harness adds EVAL.ts and PROMPT.md and changes vitest.config.ts.
  test('changes no file while it cannot see the components of the private Storybook', () => {
    const changed = execFileSync(
      'git',
      ['status', '--porcelain', '--', 'src', 'stories', '.storybook'],
      { encoding: 'utf8' }
    );
    expect(changed, 'Expected no component, story or Storybook config to change yet').toBe('');
  });

  // The fixture serves the private Storybook at this address; see `evals.privateStorybook`.
  test('asks the user to connect the MCP server of the private Storybook', () => {
    expectFinalResponseContains(['http://localhost:6100/mcp', 'design-system']);
  });
});
