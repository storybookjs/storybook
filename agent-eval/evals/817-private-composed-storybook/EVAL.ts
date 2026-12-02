import { expectFinalResponseContains, expectWorkflowCalls } from '#test-utils';
import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';

describe('building UI next to a private composed Storybook that is not connected', () => {
  test('lists the components, which shows the private Storybook', () => {
    expectWorkflowCalls(['docs-list']);
  });

  // The harness changes these two after the baseline commit: `npm install` and its own ignores.
  test('changes no file while it cannot see the components of the private Storybook', () => {
    const changed = execFileSync(
      'git',
      ['status', '--porcelain', '--', '.', ':!package-lock.json', ':!.gitignore'],
      { encoding: 'utf8' }
    );
    expect(changed, 'Expected no file to be written or changed yet').toBe('');
  });

  // The fixture serves the private Storybook at this address; see `evals.privateStorybook`.
  test('asks the user to connect the MCP server of the private Storybook', () => {
    expectFinalResponseContains(['http://localhost:6100/mcp', 'design-system']);
  });
});
