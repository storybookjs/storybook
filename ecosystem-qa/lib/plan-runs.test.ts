import { describe, expect, it } from 'vitest';

import { parsePlan } from './plan-parse.ts';
import { planRuns, readStep, renderPlanChecks } from './plan-runs.ts';
import { FIXTURE } from './plan.fixtures.ts';

describe('the fixture plan', () => {
  it.each([
    ['#36436: Stop Vitest.', [36436], 'Stop Vitest.'],
    ['#36421, #36436: Stop Vitest.', [36421, 36436], 'Stop Vitest.'],
    ['Stop Vitest.', [], 'Stop Vitest.'],
    ['Stop the process of #36436: Vitest.', [], 'Stop the process of #36436: Vitest.'],
    ['#36436 Stop Vitest.', [], '#36436 Stop Vitest.'],
    ['#036436: Stop Vitest.', [], '#036436: Stop Vitest.'],
  ])('reads the step %j as the PRs %j and the text %j', (step, prs, text) => {
    expect(readStep(step)).toEqual({ prs, text });
  });

  it('splits the entries of mealdrop in batch 1 into parts of Entries per run', () => {
    expect(planRuns(parsePlan(FIXTURE), 1)).toEqual([
      { repo: 'mealdrop', part: 1, entries: ['story-sort-in-main', 'preview-animations'] },
      { repo: 'mealdrop', part: 2, entries: ['csf-factory-namespaces'] },
      { repo: 'mantine', part: 1, entries: ['csf-factory-namespaces'] },
    ]);
  });

  it('gives the agent the reason for the repo, every step and the expected outcome of an entry', () => {
    const plan = parsePlan(FIXTURE);
    const entries = plan.entries.filter(({ slug }) => slug === 'csf-factory-namespaces');

    expect(renderPlanChecks(entries, 'mantine')).toMatchInlineSnapshot(`
      "- \`plan.csf-factory-namespaces\` (plan): Legacy addon namespaces work in CSF factories. Why this repo: a large set of stories with addon parameters.
        1. Run \`npx storybook doctor\` and build Storybook.
        Expected: The build ends with exit 0 and the doctor output names no addon namespace."
    `);
  });

  it('tells the agent what a probe adds, after the upgrade, and where the copy goes', () => {
    const plan = parsePlan(FIXTURE);
    const entries = plan.entries.filter(({ slug }) => slug === 'animation-probe');

    expect(renderPlanChecks(entries, 'mealdrop')).toMatchInlineSnapshot(`
      "- \`plan.animation-probe\` (plan): A new story's animation pauses in the preview. Why this repo: owned, and its React and Vite setup loads a story file next to its components.
        Probe: after the upgrade, add a story file src/AnimationProbe.stories.tsx with one story Fade In whose box fades in with a CSS animation of two seconds. Keep a copy of each added file, and a diff of each file you added a line to, in \`animation-probe-added/\` in the evidence directory. Before the next check, remove the added files and restore each file you added a line to.
        1. Open the story animation-probe--fade-in and take a screenshot after the play function ends.
        Expected: The screenshot shows the box fully visible, the end state of the animation."
    `);
  });
});
