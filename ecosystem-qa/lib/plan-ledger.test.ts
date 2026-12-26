import { describe, expect, it } from 'vitest';

import { renderLedger } from './plan-ledger.ts';
import { parsePlan } from './plan-parse.ts';
import {
  FIXTURE,
  GROUP_CHECK,
  skipPr,
  UI_DECISION,
  WINDOW,
  WINDOWS_CHECK,
  WINDOWS_WHY,
} from './plan.fixtures.ts';

const LINKS_CHECK =
  "In a React project with the Storybook Links addon, render a link whose `href` is `hrefToSync('Example/Button', 'Primary')` in a story, and click it: it opens that story.";

const STATE_WHY = 'no repo of the catalog has the state it acts on';

describe('renderLedger', () => {
  it('names a PR of the window that the plan does not decide as nowhere', () => {
    const window = {
      ...WINDOW,
      prs: [...WINDOW.prs, skipPr(40000, 'Core: Something new', 'Core')],
    };

    expect(renderLedger(parsePlan(FIXTURE), window)).toContain(
      '| 40000 | qa:skip | Core | Core: Something new | nowhere |'
    );
  });

  it('names for every PR of the window where it is in the plan, or why it is not', () => {
    const rows = renderLedger(parsePlan(FIXTURE), WINDOW)
      .split('\n')
      .filter((line) => /^\| \d/.test(line))
      .map((line) => line.slice(2, -2).split(' | '));

    expect(rows.map(([number, , , , where]) => [Number(number), where])).toEqual([
      [31900, 'tested by `preview-animations`; tested by `animation-probe`'],
      [33422, 'tested by `sidebar-tree`'],
      [34799, 'group `tooling`: none: no effect that a project can show'],
      [35509, `tested by \`sidebar-tree\`; group \`ui\`: ${UI_DECISION}`],
      [35618, "no QA: the monorepo's docs E2E tests cover the timing"],
      [35658, 'tested by `csf-factory-namespaces`'],
      [36137, 'tested by `story-sort-in-main`'],
      [36153, 'verified by hand'],
      [36189, `group \`addon-links\`: manual: ${LINKS_CHECK} Why: ${STATE_WHY}`],
      [36307, `group \`windows\`: manual: ${GROUP_CHECK} Why: ${WINDOWS_WHY}`],
      [36664, "no QA: a change of this repository's CI, no project can see it"],
      [37344, `manual QA: ${WINDOWS_CHECK}`],
    ]);
  });
});
