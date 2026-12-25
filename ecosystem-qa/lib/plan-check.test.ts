import { describe, expect, it } from 'vitest';

import { formatPlanText } from './plan-check.ts';
import { renderPlan } from './plan-layout.ts';
import { parsePlan } from './plan-parse.ts';
import {
  CATALOG,
  edited,
  FIXTURE,
  lineOf,
  pr,
  PROBE,
  problemsOf,
  rendered,
  replaced,
  RTL_CHECK,
  RTL_WHY,
  UI_DECISION,
  WINDOW,
  windowPr,
  WINDOWS_CHECK,
  WINDOWS_WHY,
} from './plan.fixtures.ts';

describe('the fixture plan', () => {
  it('is in its rendered form and passes every rule', () => {
    expect(renderPlan(parsePlan(FIXTURE))).toBe(FIXTURE);
    expect(problemsOf(FIXTURE)).toEqual([]);
  });

  it('reads the PRs that a step starts with, and passes every rule when no step names one', () => {
    const plan = parsePlan(FIXTURE);
    const unnamed = edited('- Step: #33422, #35509: Start', '- Step: Start');

    expect(plan.entries.find(({ slug }) => slug === 'sidebar-tree')?.steps).toEqual([
      '#33422, #35509: Start the dev server, open `http://localhost:6006`, and take a screenshot of the expanded sidebar.',
    ]);
    expect(problemsOf(unnamed)).toEqual([]);
  });

  it('matches the window it was rendered from', () => {
    expect(problemsOf(FIXTURE, { window: WINDOW })).toEqual([]);
  });
});

describe('a probe', () => {
  it('refuses a batch that holds a probe and a normal entry, at the batch line of the one that differs', () => {
    const text = edited('- Batch: 3', '- Batch: 2');

    expect(problemsOf(text)).toEqual([
      {
        line: lineOf(text, '- Probe: ') - 1,
        message:
          'batch 2 holds the probe `animation-probe` and the entry `sidebar-tree`, which is no probe: a batch holds probes only or no probe',
      },
    ]);
  });

  it.each([
    ['a link', 'see [the docs](http://localhost:6006/docs)', 'probe: expected no Markdown link'],
    ['a "<"', 'a story that renders <div> with a fade', 'probe: expected no "<" and no ">"'],
    ['a second line', 'a story\n- Probe: and another', 'not in its rendered form'],
    [
      'a leading "Adds"',
      'Adds a story file src/AnimationProbe.stories.tsx with one story',
      'probe: expected the line to name what is added, because it reads after "add": drop the leading "add" or "adds"',
    ],
    [
      'a leading "add"',
      'add a story file src/AnimationProbe.stories.tsx with one story',
      'probe: expected the line to name what is added',
    ],
  ])('refuses a probe line with %s, at that line', (_, probe, message) => {
    const text = replaced(FIXTURE, `- Probe: ${PROBE}`, `- Probe: ${probe}`);

    expect(problemsOf(text)).toEqual([
      { line: lineOf(text, '- Probe: '), message: expect.stringContaining(message) },
    ]);
  });

  it.each([
    [
      'a step',
      '- Step: Open a story with a transition',
      '- Step: Probe: after the upgrade, add a story file src/Fake.stories.tsx with one story',
      'Probe:',
    ],
    [
      'a title',
      '### `preview-animations` Animations pause',
      '### `preview-animations` probe: Animations pause',
      'probe:',
    ],
    [
      'the reason of a repo',
      '- Repo `mealdrop`: its stories animate with CSS transitions',
      '- Repo `mealdrop`: its stories animate. PROBE : add a story file src/Fake.stories.tsx',
      'PROBE :',
    ],
    [
      'an expected outcome',
      '- Expected: The screenshot shows the end state of the transition',
      '- Expected: Probe: the screenshot shows the end state of the transition',
      'Probe:',
    ],
    [
      'a step, with the colon escaped as GitHub shows it unescaped',
      '- Step: Open a story with a transition',
      '- Step: Probe\\: after the upgrade, add a story file src/Fake.stories.tsx',
      'Probe\\:',
    ],
  ])('refuses "Probe:" in %s of a normal entry, at that line', (_, from, to, token) => {
    const text = edited(from, to);

    expect(problemsOf(text)).toEqual([
      {
        line: lineOf(text, to),
        message: `holds "${token}", which marks a probe and stands only in the "- Probe:" line of one: reword the text`,
      },
    ]);
  });

  it('refuses a probe line with a URL off localhost, at that line', () => {
    const text = edited(
      `- Probe: ${PROBE}`,
      '- Probe: a story that loads https://example.com/x.css'
    );

    expect(problemsOf(text)).toEqual([
      {
        line: lineOf(text, '- Probe: '),
        message: 'https://example.com/x.css has the host example.com, not localhost',
      },
    ]);
  });
});

describe('a group that an entry tests in part', () => {
  it.each([
    ['without its reason', `\`sidebar-tree\`; manual for the rest: ${RTL_CHECK}`],
    ['with an empty check', '`sidebar-tree`; manual for the rest:  Why: no repo has it'],
  ])('refuses a manual rest %s, at the row of the group', (_, cell) => {
    const text = replaced(FIXTURE, UI_DECISION, cell);

    expect(problemsOf(text)).toEqual([
      {
        line: lineOf(text, '| `ui` |'),
        message: expect.stringContaining('expected a check and its reason, as "<entries>; manual'),
      },
    ]);
  });

  it.each([
    [
      'the separator twice',
      `\`sidebar-tree\`; manual for the rest: ; manual for the rest: ${RTL_CHECK} Why: ${RTL_WHY}`,
      'expected "; manual for the rest:" once in the decision, found it twice',
    ],
    [
      'a second rest',
      `${UI_DECISION}; manual for the rest: Open the docs page in right-to-left Why: no repo has it`,
      'expected "Why:" once in the decision, found it twice',
    ],
    [
      'a manual check with "Why:" twice',
      `manual: ${RTL_CHECK} Why: ${RTL_WHY} Why: no repo has it`,
      'expected "Why:" once in the decision, found it twice',
    ],
    [
      'no QA and "Why:" twice',
      'none: no effect Why: a project Why: can show',
      'expected "Why:" once in the decision, found it twice',
    ],
  ])('refuses a decision with %s, at the row of the group', (_, cell, message) => {
    const text = replaced(FIXTURE, UI_DECISION, cell);

    expect(problemsOf(text)).toEqual([{ line: lineOf(text, '| `ui` |'), message }]);
  });
});

describe('a file that is not in its rendered form', () => {
  it('fails at the first line that differs, and names the command that formats it', () => {
    const text = replaced(FIXTURE, `| a change of this`, `|  a change of this`);

    expect(problemsOf(text)).toEqual([
      {
        line: lineOf(text, 'a change of this'),
        message:
          'not in its rendered form, expected "| a change of this repository\'s CI, no project can see it | [#36664](https://github.com/storybookjs/storybook/pull/36664) |"; run `node ecosystem-qa/qa-plan.ts format <file>` to write the plan in that form',
      },
    ]);
  });

  it('fails at a row of the overview that differs from its entry', () => {
    const text = replaced(FIXTURE, '| `mealdrop`, `mantine` | 1 |', '| `mantine` | 1 |');

    expect(problemsOf(text)).toEqual([
      {
        line: lineOf(text, '| `mantine` | 1 |'),
        message: expect.stringContaining('| `mealdrop`, `mantine` | 1 |'),
      },
    ]);
  });

  it('fails at an overview row whose entry is gone', () => {
    const entry = FIXTURE.indexOf('### `sidebar-tree`');
    const text = `${FIXTURE.slice(0, entry).trimEnd()}\n`;

    expect(problemsOf(text)).toEqual([
      { line: lineOf(text, '| `sidebar-tree`'), message: expect.stringContaining('rendered form') },
    ]);
  });

  it('fails at a line the parser skipped', () => {
    const text = replaced(FIXTURE, '## Discovered repos', 'A note.\n\n## Discovered repos');

    expect(problemsOf(text)).toEqual([
      { line: lineOf(text, 'A note.'), message: 'expected "## Discovered repos"' },
    ]);
  });

  it('names a line after the last entry as one that belongs to no entry', () => {
    const text = `${FIXTURE}A note.\n`;

    expect(problemsOf(text)).toEqual([
      { line: lineOf(text, 'A note.'), message: 'unexpected line after the last entry' },
    ]);
  });

  it('fails without its final newline', () => {
    expect(problemsOf(FIXTURE.trimEnd())).toEqual([
      {
        line: FIXTURE.split('\n').length,
        message: expect.stringContaining('the end of the file after a newline'),
      },
    ]);
  });
});

describe('formatPlanText', () => {
  const lines = FIXTURE.split('\n');
  const swapped = (first: string, second: string) => {
    const a = lines.findIndex((line) => line.startsWith(first));
    const b = lines.findIndex((line) => line.startsWith(second));
    return lines.map((line, i) => (i === a ? lines[b] : i === b ? lines[a] : line)).join('\n');
  };
  const twice = (line: string, again: string) => replaced(FIXTURE, line, `${line}\n${again}`);
  const added = [
    '### `docs-toc` The table of contents of a docs page',
    '',
    `- PRs: ${pr(31900)}`,
    '- Batch: 1',
    '- Repo `mealdrop`: has docs pages',
    '- Step: Open a docs page.',
    '- Expected: The table of contents lists every heading.',
  ].join('\n');
  const probeRow = lines.find((line) => line.startsWith('| Probe: `animation-probe`'))!;
  const previewRow = lines.find((line) => line.startsWith('| `preview-animations`'))!;
  const previewInBatch2 = replaced(
    FIXTURE,
    `- PRs: ${pr(31900)}\n- Batch: 1`,
    `- PRs: ${pr(31900)}\n- Batch: 2`
  );
  const lost =
    'format would drop or change this line: a field written twice keeps only its last value, so remove the one you do not mean';
  const overview =
    'format writes the overview from the entries under "## Steps", and this row disagrees with its entry or has none: when the entry is what you changed, delete this row and run format again; when this row is what you changed, change or add the entry instead';

  type Refusal = { at: string; after?: number; message?: string }[];
  it.each<[string, string, { text: string } | Refusal]>([
    [
      'other padding in a table',
      replaced(FIXTURE, '| Line | 11.0 |', '|   Line |  11.0   |'),
      { text: FIXTURE },
    ],
    [
      'a separator row without spaces',
      replaced(FIXTURE, '| --- | --- |\n', '|---|---|\n'),
      { text: FIXTURE },
    ],
    ['a missing blank line', replaced(FIXTURE, '## Steps\n\n', '## Steps\n'), { text: FIXTURE }],
    ['an extra blank line', replaced(FIXTURE, '## Steps\n', '\n\n## Steps\n'), { text: FIXTURE }],
    [
      'trailing spaces after a row',
      replaced(FIXTURE, '| Line | 11.0 |', '| Line | 11.0 |   '),
      { text: FIXTURE },
    ],
    [
      'trailing spaces after a section heading',
      replaced(FIXTURE, '## Steps\n', '## Steps   \n'),
      { text: FIXTURE },
    ],
    ['no final newline', FIXTURE.trimEnd(), { text: FIXTURE }],
    ['two final newlines', `${FIXTURE}\n`, { text: FIXTURE }],
    ['two meta rows swapped', swapped('| Line |', '| Version |'), { text: FIXTURE }],
    [
      'the fields of an entry in another order',
      swapped('- PRs: [#36137]', '- Batch: 1'),
      { text: FIXTURE },
    ],
    [
      'two rows of the overview swapped',
      swapped('| `story-sort', '| `preview-animations`'),
      { text: FIXTURE },
    ],
    ['a row of the overview deleted', replaced(FIXTURE, `${probeRow}\n`, ''), { text: FIXTURE }],
    [
      'an entry added under "## Steps" only',
      `${FIXTURE}\n${added}\n`,
      {
        text: replaced(
          `${FIXTURE}\n${added}\n`,
          probeRow,
          `${probeRow}\n| \`docs-toc\` The table of contents of a docs page | 1 | \`mealdrop\` | 1 |`
        ),
      },
    ],
    ['nothing to change', FIXTURE, { text: FIXTURE }],
    [
      'a line that the parser cannot read',
      replaced(FIXTURE, 'docs E2E tests cover', 'docs E2E tests\ncover'),
      [{ at: 'docs E2E tests', message: 'expected a table row that starts and ends with "|"' }],
    ],
    [
      'a second PRs field',
      twice(`- PRs: ${pr(31900)}\n- Batch: 1`, `- PRs: ${pr(36137)}`),
      [{ at: `- PRs: ${pr(31900)}` }],
    ],
    [
      'a second Batch field',
      twice(`- PRs: ${pr(31900)}\n- Batch: 1`, '- Batch: 2'),
      [
        { at: '| `preview-animations`', message: overview },
        { at: `- PRs: ${pr(31900)}`, after: 1 },
      ],
    ],
    [
      'a Batch field written twice alike',
      twice(`- PRs: ${pr(31900)}\n- Batch: 1`, '- Batch: 1'),
      [{ at: `- PRs: ${pr(31900)}`, after: 2 }],
    ],
    [
      'a second Expected field',
      twice(
        '- Expected: The screenshot shows the end state of the transition, the same as the baseline.',
        '- Expected: Nothing changes.'
      ),
      [{ at: '- Expected: The screenshot shows the end state of the transition' }],
    ],
    [
      'a second Probe field',
      twice(`- Probe: ${PROBE}`, '- Probe: a story file src/Other.stories.tsx'),
      [{ at: `- Probe: ${PROBE}` }],
    ],
    [
      'a meta row written twice',
      replaced(
        FIXTURE,
        '| Entries per run | 2 |',
        '| Entries per run | 3 |\n| Entries per run | 2 |'
      ),
      [{ at: '| Entries per run | 3 |' }],
    ],
    [
      'another batch in a row of the overview',
      replaced(FIXTURE, previewRow, previewRow.replace('| 1 |', '| 2 |')),
      [{ at: '| `preview-animations`', message: overview }],
    ],
    [
      'another batch in an entry and its old row of the overview',
      previewInBatch2,
      [{ at: '| `preview-animations`', message: overview }],
    ],
    [
      'another batch in an entry whose row of the overview is deleted',
      replaced(previewInBatch2, `${previewRow}\n`, ''),
      {
        text: replaced(previewInBatch2, previewRow, previewRow.replace('| 1 |', '| 2 |')),
      },
    ],
    [
      'another title in a row of the overview',
      replaced(FIXTURE, previewRow, previewRow.replace(' only in the preview', '')),
      [{ at: '| `preview-animations`', message: overview }],
    ],
    [
      'a row of the overview without an entry',
      replaced(FIXTURE, previewRow, `| \`ghost\` A ghost | 1 | \`mealdrop\` | 1 |\n${previewRow}`),
      [{ at: '| `ghost`', message: overview }],
    ],
  ])('writes or refuses a plan with %s', (_, text, want) => {
    if (!Array.isArray(want)) {
      expect(formatPlanText(text)).toEqual(want);
      expect(problemsOf(want.text)).toEqual([]);
    } else {
      const problems = want.map(({ at, after = 0, message = lost }) => ({
        line: lineOf(text, at) + after,
        message,
      }));
      expect(formatPlanText(text)).toEqual({ problems });
    }
  });
});

describe('checkPlanText', () => {
  const testedInPart = edited(`- PRs: ${pr(31900)}`, `- PRs: ${pr(31900)}, ${pr(37344)}`);

  it('accepts a PR that an entry tests in part and a row of manual QA holds for the rest', () => {
    expect(problemsOf(testedInPart, { window: WINDOW })).toEqual([]);
  });

  it('refuses an entry PR in the row of PRs without a decision', () => {
    const text = rendered(
      replaced(testedInPart, `| ${WINDOWS_CHECK} | ${WINDOWS_WHY} |`, '|  |  |')
    );

    expect(problemsOf(text)).toContainEqual({
      line: lineOf(text, `|  |  | ${pr(37344)} |`),
      message:
        '#37344 is tested by `preview-animations`, so it has no row in "PRs that need manual QA"',
    });
  });

  it('refuses a discovered id used twice at its second row', () => {
    const row = FIXTURE.split('\n').find((line) => line.startsWith('| `primer-react` |'))!;
    const text = replaced(FIXTURE, row, `${row}\n${row}`);

    expect(problemsOf(text)).toEqual([
      { line: lineOf(text, row) + 1, message: 'the id `primer-react` is used twice' },
    ]);
  });

  it('refuses a catalog entry more than one major behind the line', () => {
    const catalog = CATALOG.map((entry) =>
      entry.id === 'mantine' ? { ...entry, tags: { ...entry.tags!, major: 9 } } : entry
    );

    expect(problemsOf(FIXTURE, { catalog })).toEqual([
      {
        line: lineOf(FIXTURE, '- Repo `mantine`'),
        message: '`mantine` is on Storybook 9, more than one major behind 11.0',
      },
    ]);
  });

  it('names a PR of the window that is in no place, and a place of a PR that is not in the window', () => {
    const window = {
      ...WINDOW,
      prs: [...WINDOW.prs, windowPr({ number: 40000, title: 'Core: Something new', area: 'Core' })],
    };
    const text = replaced(FIXTURE, pr(36664), pr(36665));
    const heading = '## PRs that need manual QA';
    const nowhere = 'in no entry and no row of "PRs that need manual QA" or "PRs that need no QA"';

    expect(problemsOf(text, { window })).toEqual([
      { line: lineOf(text, heading), message: `#36664 of the window is ${nowhere}` },
      { line: lineOf(text, heading), message: `#40000 of the window is ${nowhere}` },
      { line: lineOf(text, pr(36665)), message: '#36665 is not in the window' },
    ]);
  });

  it.each([
    [
      'an entry PR that the window does not hold',
      `- PRs: ${pr(31900)}`,
      `- PRs: ${pr(31900)}, ${pr(40000)}`,
      `- PRs: ${pr(31900)}`,
      '#40000 is not in the window',
    ],
    [
      'an entry PR that was verified by hand',
      `- PRs: ${pr(31900)}`,
      `- PRs: ${pr(31900)}, ${pr(36153)}`,
      `- PRs: ${pr(31900)}`,
      '#36153 is verified by hand in the window, so the plan does not decide it',
    ],
    [
      'a PR marked qa:skip that is in no group',
      ` | ${pr(34799)} |`,
      ' |  |',
      '## Groups of PRs marked qa:skip',
      '#34799 of the window is in no row of "Groups of PRs marked qa:skip"',
    ],
    [
      'a PR marked qa:skip whose group row is gone',
      FIXTURE.split('\n').find((line) => line.startsWith('| `addon-links` |'))!,
      '',
      '## Groups of PRs marked qa:skip',
      '#36189 of the window is in no row of "Groups of PRs marked qa:skip"',
    ],
    [
      'a PR marked qa:skip in a row of PRs that need no QA',
      `| ${pr(36664)} |`,
      `| ${pr(36664)}, ${pr(35509)} |`,
      `| ${pr(36664)}, ${pr(35509)} |`,
      '#35509 is marked qa:skip, so it belongs in a group',
    ],
    [
      'a PR that needs QA in a group',
      ` | ${pr(34799)} |`,
      ` | ${pr(34799)}, ${pr(36664)} |`,
      ` | ${pr(34799)}, ${pr(36664)} |`,
      '#36664 is not marked qa:skip, so it belongs in no group',
    ],
  ])('refuses against the window %s', (_, from, to, lineNeedle, message) => {
    const text = edited(from, to);

    expect(problemsOf(text, { window: WINDOW })).toContainEqual({
      line: lineOf(text, lineNeedle),
      message,
    });
  });

  it.each([[['qa:skip']], [['maintenance', 'qa:skip']], [['dependencies', 'ci', 'qa:skip']]])(
    'refuses a PR marked qa:skip with the labels %j that is in no group',
    (labels) => {
      const skipped = windowPr({
        number: 40000,
        title: 'Build: Bump a tool',
        status: 'skip',
        labels,
      });
      const window = { ...WINDOW, prs: [...WINDOW.prs, skipped] };

      expect(problemsOf(FIXTURE, { window })).toEqual([
        {
          line: lineOf(FIXTURE, '## Groups of PRs marked qa:skip'),
          message: '#40000 of the window is in no row of "Groups of PRs marked qa:skip"',
        },
      ]);
    }
  );

  it('takes a PR marked qa:needed and one without a QA label in one row', () => {
    const text = edited(`| ${pr(35618)} |`, `| ${pr(35618)}, ${pr(36664)} |`).replace(
      `\n| a change of this repository's CI, no project can see it | ${pr(36664)} |`,
      ''
    );

    expect(problemsOf(text, { window: WINDOW })).toEqual([]);
  });

  it('names the tags of the window when the plan was written for other ones', () => {
    const window = { ...WINDOW, from: 'v10.5.0' };

    expect(problemsOf(FIXTURE, { window })).toEqual([
      {
        line: lineOf(FIXTURE, '| Window start |'),
        message: 'the window has `v10.5.0` a77777356be2aeaff89d7a2b25254db7b2318392',
      },
    ]);
  });
});
