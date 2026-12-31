import { describe, expect, it } from 'vitest';

import { diffPlans } from './plan-diff.ts';
import type { DiscoveredRepo, Plan } from './plan-schema.ts';
import type { Window } from './window.ts';

const START = 'a'.repeat(40);
const END = 'b'.repeat(40);

const WINDOW: Window = { from: 'v10.6.0', fromSha: START, to: 'v11.0.0', toSha: END, prs: [] };

const REPO: DiscoveredRepo = {
  id: 'wrfcoin-frontend',
  repo: 'wrfcoin/frontend',
  commit: 'c'.repeat(40),
  packageManager: 'npm',
  storybookDir: '.',
  major: 10,
  stars: 12,
  pushedAt: '2026-11-16T14:42:00Z',
  reason: 'Its main file sets `argTypeTargetsV7`.',
};

const plan = (...discovered: DiscoveredRepo[]): Plan => ({
  line: '11.0',
  version: '11.0.0',
  start: { tag: 'v10.6.0', sha: START },
  end: { tag: 'v11.0.0', sha: END },
  entriesPerRun: 4,
  entries: [],
  manual: [],
  none: [],
  groups: [],
  discovered,
});

const diffLines = (before: Plan, after: Plan) => diffPlans(before, after, WINDOW, []).lines;

describe('diffPlans', () => {
  it('prints nothing for the same discovered repos', () => {
    expect(diffLines(plan(REPO), plan({ ...REPO }))).toEqual([]);
  });

  it('prints the changed fields of a discovered repo that keeps its id', () => {
    const moved = { ...REPO, commit: 'd'.repeat(40), storybookDir: 'apps/web' };
    const renamed = { ...REPO, repo: 'wrfcoin/web' };

    expect(diffLines(plan(REPO), plan(moved))).toEqual([
      'Discovered repo changed: `wrfcoin-frontend` wrfcoin/frontend, in its commit, storybookDir',
    ]);
    expect(diffLines(plan(REPO), plan(renamed))).toEqual([
      'Discovered repo changed: `wrfcoin-frontend` wrfcoin/frontend -> `wrfcoin-frontend` wrfcoin/web, in its repo',
    ]);
  });
});
