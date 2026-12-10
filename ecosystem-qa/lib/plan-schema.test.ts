import { describe, expect, it } from 'vitest';

import { PlanDraft } from './plan-schema.ts';
import { RTL_CHECK, RTL_WHY } from './plan.fixtures.ts';

describe('a group that an entry tests in part', () => {
  it('refuses a draft that gives a PR outside a group entries and a manual check in one decision', () => {
    expect(
      PlanDraft.safeParse({
        decisions: { '37344': { entries: ['sidebar-tree'], manual: RTL_CHECK, why: RTL_WHY } },
      }).success
    ).toBe(false);
  });
});
