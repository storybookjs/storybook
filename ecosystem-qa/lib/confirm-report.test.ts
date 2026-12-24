import { describe, expect, it } from 'vitest';

import { confirmationLines } from './confirm-report.ts';
import type { Confirmation } from './schema.ts';

const confirmation: Confirmation = {
  verdict: 'regression',
  reason: '',
  candidate: { version: '11.1.0' },
  control: { version: '11.0.8' },
  replays: {
    candidate: { result: 'bad', symptom: 'HTTP 404' },
    control: { result: 'good' },
  },
  investigation: {
    mergedPrs: 48,
    suspects: [{ number: 1, title: 'Core: Tidy the manifest', matches: ['manifest'] }],
    buildPrs: [],
    issues: [{ number: 2, title: 'Manifest answers 404 for @someone', state: 'open' }],
    problems: [],
  },
};
const render = (overrides: Partial<Confirmation> = {}) =>
  confirmationLines({ ...confirmation, ...overrides }).join('\n');

describe('confirmationLines', () => {
  it('leads a regression with the alarm and folds the leads', () => {
    expect(render()).toMatchInlineSnapshot(`
      "🚨 **Regression.** It fails on 11.1.0 and passes on 11.0.8, the stable version before it.

      \`\`\`text
      11.1.0:
        bad: HTTP 404
      11.0.8:
        good
      \`\`\`

      <details>
      <summary>Where to look: PRs and issues that share words with this finding</summary>

      None of these is a proven cause.

      PRs only in the version under test (48 in all):

      - [#1](https://redirect.github.com/storybookjs/storybook/issues/1) \`Core: Tidy the manifest\`, shares \`manifest\`

      Related issues:

      - [#2](https://redirect.github.com/storybookjs/storybook/issues/2) \`Manifest answers 404 for @someone\` (open)

      </details>"
    `);
  });

  it('warns that a build can fail because of how it installs', () => {
    expect(render({ candidate: { version: '11.1.0', build: 'b'.repeat(40) } })).toContain(
      'check that the failure does not come from how it installs'
    );
  });

  it('keeps what a script printed inside the fence', () => {
    const symptom = 'x\n```\n# @someone';

    expect(
      render({ replays: { candidate: { result: 'bad', symptom }, control: { result: 'good' } } })
    ).toContain('````text\n');
  });

  it('says which part of the investigation could not be read', () => {
    const investigation = { ...confirmation.investigation!, problems: ['HTTP 403'] };

    expect(render({ investigation })).toContain('Not complete:\n\n```text\nHTTP 403\n```');
  });

  it('gives no alarm for another verdict', () => {
    expect(render({ verdict: 'pre-existing' })).toMatch(/^\*\*Not a regression\.\*\*/);
  });
});
