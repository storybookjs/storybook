import { describe, expect, it } from 'vitest';

import { draftOfPlan, ENTRIES_PER_RUN, planFromWindow } from './plan-draft.ts';
import { renderPlan } from './plan-layout.ts';
import { parsePlan } from './plan-parse.ts';
import { PlanDraft } from './plan-schema.ts';
import { Window, type WindowPr } from './window.ts';
import {
  FIXTURE,
  problemsOf,
  skipPr,
  WINDOW,
  windowPr,
  WINDOWS_CHECK,
  WINDOWS_WHY,
} from './plan.fixtures.ts';

const windowOf = (prs: WindowPr[]): Window => ({
  from: 'v10.6.0',
  fromSha: 'a77777356be2aeaff89d7a2b25254db7b2318392',
  to: 'v11.0.0-beta.3',
  toSha: 'e0ecb3ec6ba3648e9e5d2cf74002adec6aefe561',
  prs,
});

describe('draftOfPlan', () => {
  const plan = { ...parsePlan(FIXTURE), entriesPerRun: ENTRIES_PER_RUN };
  const undecided = structuredClone(plan);
  undecided.manual = [{ check: null, why: null, prs: [37344] }];
  const [ui, tooling, ...rest] = undecided.groups;
  undecided.groups = [ui!, { ...tooling!, prs: [] }, ...rest, { slug: null, prs: tooling!.prs }];
  const testedInPart = structuredClone(plan);
  testedInPart.entries[1]!.prs.push(37344);

  it.each([
    ['a finished plan', plan],
    ['a plan with an undecided row and an ungrouped PR', undecided],
    ['a plan with a PR that an entry tests in part and a row of manual QA holds', testedInPart],
  ])('gives for %s the JSON draft from which render writes it again', (_, it) => {
    const draft = PlanDraft.parse(JSON.parse(JSON.stringify(draftOfPlan(it))));

    expect(renderPlan(planFromWindow(WINDOW, draft))).toBe(renderPlan(it));
  });

  it('decides a PR for every entry that lists it, and leaves a grouped PR to its group', () => {
    expect(draftOfPlan(plan).decisions).toEqual({
      '31900': { entries: ['preview-animations', 'animation-probe'] },
      '33422': { entries: ['sidebar-tree'] },
      '35618': { none: "the monorepo's docs E2E tests cover the timing" },
      '35658': { entries: ['csf-factory-namespaces'] },
      '36137': { entries: ['story-sort-in-main'] },
      '36664': { none: "a change of this repository's CI, no project can see it" },
      '37344': { manual: WINDOWS_CHECK, why: WINDOWS_WHY },
    });
  });
});

describe('planFromWindow', () => {
  const needed = windowPr({ number: 1, title: 'Core: Keep a title', area: 'Core' });
  const grouped = skipPr(2, 'UI: Rebuild the sidebar', 'UI');
  const entry = {
    slug: 'sidebar',
    title: 'The sidebar',
    prs: [1],
    batch: 1,
    repos: [{ id: 'mealdrop', reason: 'a sidebar' }],
    steps: ['Open the sidebar.'],
    expected: 'It opens.',
  };

  it('keeps a pipe and a backtick of a reason through render and parse', () => {
    const draft = PlanDraft.parse({ decisions: { '1': { none: 'only `a | b` shows it' } } });
    const text = renderPlan(planFromWindow(windowOf([needed]), draft));

    expect(parsePlan(text).none[0]!.reason).toBe('only `a | b` shows it');
    expect(problemsOf(text)).toEqual([]);
  });

  it.each([
    ['a PR', { decisions: { '1': { skip: 'only CI can see it' } } }, ['decisions', '1']],
    [
      'a group',
      { groups: [{ slug: 'ci', source: 'area CI', decision: { skip: 'only CI' } }] },
      ['groups', 0, 'decision'],
    ],
  ])('refuses a draft that still skips %s', (_, draft, path) => {
    const result = PlanDraft.safeParse(draft);

    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path,
        message:
          '"skip" is no decision: choose "manual" with the check a person does, or "none" with the reason no QA is needed',
      }),
    ]);
  });

  it('puts PRs with one manual check into one row, apart from the PRs without a decision', () => {
    const other = windowPr({ number: 3, title: 'CLI: Other', area: 'CLI' });
    const undecided = windowPr({ number: 4, title: 'CLI: Third', area: 'CLI' });
    const manual = { manual: 'On Windows 11, run `npx storybook dev`.', why: 'only Windows' };
    const draft = PlanDraft.parse({ decisions: { '1': manual, '3': manual } });

    expect(planFromWindow(windowOf([needed, other, undecided]), draft).manual).toEqual([
      { check: manual.manual, why: manual.why, prs: [1, 3] },
      { check: null, why: null, prs: [4] },
    ]);
  });

  it('keeps one check with two reasons in two rows, so neither reason is lost', () => {
    const other = windowPr({ number: 3, title: 'CLI: Other', area: 'CLI' });
    const check = 'On Windows 11, run `npx storybook dev`.';
    const draft = PlanDraft.parse({
      decisions: {
        '1': { manual: check, why: 'only Windows' },
        '3': { manual: check, why: 'a race' },
      },
    });

    expect(planFromWindow(windowOf([needed, other]), draft).manual).toEqual([
      { check, why: 'only Windows', prs: [1] },
      { check, why: 'a race', prs: [3] },
    ]);
  });

  it('leaves every PR of a skeleton undecided, so the check names each of them', () => {
    const text = renderPlan(planFromWindow(windowOf([needed, grouped]), PlanDraft.parse({})));

    expect(problemsOf(text).map((problem) => problem.message)).toEqual([
      '#1 has no decision',
      '#2 is in no group',
    ]);
  });

  it('puts PRs with one reason into one row', () => {
    const other = windowPr({ number: 3, title: 'CI: Other', area: 'CI' });
    const draft = PlanDraft.parse({
      decisions: { '1': { none: 'only CI can see it' }, '3': { none: 'only CI can see it' } },
    });

    expect(planFromWindow(windowOf([needed, other]), draft).none).toEqual([
      { reason: 'only CI can see it', prs: [1, 3] },
    ]);
  });

  it('takes entries, decisions and groups from the draft', () => {
    const window = windowOf([needed, grouped]);
    const draft = PlanDraft.parse({
      entries: [{ ...entry, prs: [1, 2] }],
      decisions: { '1': { entries: ['sidebar'] } },
      groups: [{ slug: 'ui', source: 'area UI', decision: { entries: ['sidebar'] } }],
      groupOf: { '2': 'ui' },
    });
    const text = renderPlan(planFromWindow(window, draft));

    expect(problemsOf(text, { window })).toEqual([]);
  });

  it.each([
    [
      'decides a PR the window holds in another role',
      { decisions: { '2': { none: 'no effect' } } },
      'decides #2',
    ],
    [
      'groups a PR that is not marked qa:skip',
      {
        groups: [{ slug: 'x', source: 'area X', decision: { none: 'no effect' } }],
        groupOf: { '1': 'x', '2': 'x' },
      },
      'The draft groups #1, which is not marked qa:skip in the window.',
    ],
    ['groups a PR into a group it does not have', { groupOf: { '2': 'x' } }, 'groups #2 into `x`'],
    [
      'decides a PR for an entry that does not list it',
      { entries: [{ ...entry, prs: [3] }], decisions: { '1': { entries: ['sidebar'] } } },
      'decides #1 for `sidebar`, and the entries that list it are none',
    ],
    [
      'gives no QA to a PR that an entry lists',
      { entries: [entry], decisions: { '1': { none: 'no effect' } } },
      'gives #1 no QA, and the entries `sidebar` list it',
    ],
  ])('refuses a draft that %s', (_, draft, message) => {
    expect(() => planFromWindow(windowOf([needed, grouped]), PlanDraft.parse(draft))).toThrow(
      message
    );
  });

  it('puts a PR that an entry tests in part into the entry and into its row of manual QA', () => {
    const manual = { manual: 'On Windows 11, open the sidebar.', why: 'only Windows' };
    const window = windowOf([needed]);
    const plan = planFromWindow(
      window,
      PlanDraft.parse({ entries: [entry], decisions: { '1': manual } })
    );

    expect(plan.entries[0]!.prs).toEqual([1]);
    expect(plan.manual).toEqual([{ check: manual.manual, why: manual.why, prs: [1] }]);
    expect(problemsOf(renderPlan(plan), { window })).toEqual([]);
  });

  it('puts a PR whose issue belongs to a tracking issue with QA steps into its group', () => {
    const tracked = {
      ...grouped,
      issues: [
        {
          number: 30,
          title: 'A bug',
          subIssues: 0,
          qaHeading: false,
          closes: true,
          parent: { number: 31202, title: 'Tracking', subIssues: 4, qaHeading: true },
        },
      ],
    };
    const plan = planFromWindow(windowOf([tracked]), PlanDraft.parse({}));

    expect(plan.groups).toEqual([
      {
        slug: 'issue-31202',
        source: '[#31202](https://github.com/storybookjs/storybook/issues/31202)',
        decision: null,
        prs: [2],
      },
    ]);
  });
});
