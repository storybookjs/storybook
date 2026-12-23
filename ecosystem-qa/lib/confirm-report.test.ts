import { describe, expect, it } from 'vitest';

import { reportOf, type Confirmation } from './confirm-report.ts';

const confirmation: Confirmation = {
  verdict: 'regression',
  reason: 'It fails on the version under test and passes on the stable version.',
  title: 'The manifest is gone',
  repo: 'acme/ui',
  commit: 'a'.repeat(40),
  candidate: { version: '11.1.0' },
  control: { version: '11.0.8' },
  replays: {
    candidate: [{ result: 'bad', symptom: 'HTTP 404 | empty' }],
    control: [{ result: 'good' }],
  },
  investigation: {
    mergedPrs: 48,
    suspects: [{ number: 1, title: 'Core: Tidy the manifest', matches: ['manifest'] }],
    buildPrs: [],
    issues: [{ number: 2, title: 'Manifest answers 404', state: 'open' }],
    problems: [],
  },
};

describe('reportOf', () => {
  it('leads a regression with the alarm and ends it with the leads', () => {
    expect(reportOf(confirmation)).toMatchInlineSnapshot(`
      "# 🚨 REGRESSION: The manifest is gone

      It fails on the version under test and passes on the stable version.

      Project: acme/ui at aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa

      | Version | Role | Replays |
      | --- | --- | --- |
      | 11.1.0 | under test | bad: HTTP 404 \\| empty |
      | 11.0.8 | stable | good |

      ## Where to look

      These are leads, picked by the words they share with the finding. None is a proven cause.

      ### PRs only in the version under test (48 in all)

      - https://github.com/storybookjs/storybook/issues/1 Core: Tidy the manifest (shares: manifest)

      ### Related issues

      - https://github.com/storybookjs/storybook/issues/2 Manifest answers 404 (open)
      "
    `);
  });

  it('warns that a build can fail because of how it installs', () => {
    const build = { version: '11.1.0', build: 'b'.repeat(40) };

    expect(reportOf({ ...confirmation, candidate: build })).toContain(
      'check that the failure does not come from how it installs'
    );
  });

  it('says which part of the investigation could not be read', () => {
    const investigation = {
      ...confirmation.investigation!,
      issues: [],
      problems: ['The related issues could not be searched: HTTP 403'],
    };

    expect(reportOf({ ...confirmation, investigation })).toContain(
      'Not complete. The related issues could not be searched: HTTP 403'
    );
  });

  it('reports another verdict without the alarm', () => {
    const { investigation: _, ...rest } = confirmation;

    expect(reportOf({ ...rest, verdict: 'pre-existing' })).toMatch(
      /^# pre-existing: The manifest is gone\n/
    );
  });
});
