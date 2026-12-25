import { describe, expect, it } from 'vitest';

import { parsePlan } from './plan-parse.ts';
import { FIXTURE, PROBE, RTL_CHECK, RTL_WHY } from './plan.fixtures.ts';

describe('the fixture plan', () => {
  it('reads a probe and a group that an entry tests in part, as render writes them', () => {
    const plan = parsePlan(FIXTURE);

    expect(plan.entries.find(({ slug }) => slug === 'animation-probe')?.probe).toBe(PROBE);
    expect(plan.entries.filter((entry) => entry.probe !== undefined)).toHaveLength(1);
    expect(plan.groups.find((group) => group.slug === 'ui')).toMatchObject({
      decision: { entries: ['sidebar-tree'], manual: RTL_CHECK, why: RTL_WHY },
    });
    expect(FIXTURE).toContain(
      "| Probe: `animation-probe` A new story's animation pauses in the preview | 3 |"
    );
  });
});
