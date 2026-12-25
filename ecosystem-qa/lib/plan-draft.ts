import { SEMVER } from './cycle.ts';
import { needsDecision, needsGroup } from './plan-check.ts';
import { code, issueLink } from './plan-cells.ts';
import {
  type Decision,
  type ManualRow,
  type NoQaRow,
  Plan,
  type PlanDraft,
} from './plan-schema.ts';
import type { Window, WindowPr } from './window.ts';

export const draftOfPlan = (plan: Plan): PlanDraft => {
  const grouped = new Set(plan.groups.flatMap((group) => group.prs));
  const decisions = new Map<number, NonNullable<Decision>>();
  for (const entry of plan.entries) {
    for (const pr of entry.prs.filter((it) => !grouped.has(it))) {
      const decision = decisions.get(pr);
      const slugs = decision && 'entries' in decision ? decision.entries : [];
      decisions.set(pr, { entries: [...slugs, entry.slug] });
    }
  }
  for (const row of plan.manual) {
    if (row.check !== null) {
      row.prs.forEach((pr) => decisions.set(pr, { manual: row.check, why: row.why }));
    }
  }
  for (const { reason, prs } of plan.none) {
    prs.forEach((pr) => decisions.set(pr, { none: reason }));
  }
  const named = plan.groups.flatMap((group) => (group.slug === null ? [] : [group]));
  return {
    entries: plan.entries,
    discovered: plan.discovered,
    decisions: Object.fromEntries([...decisions].map(([pr, decision]) => [String(pr), decision])),
    groups: named.map(({ slug, source, decision }) => ({ slug, source, decision })),
    groupOf: Object.fromEntries(
      named.flatMap((group) => group.prs.map((pr) => [String(pr), group.slug]))
    ),
  };
};

export const ENTRIES_PER_RUN = 4;

const trackingIssueOf = (pr: WindowPr) =>
  pr.issues
    .map((issue) =>
      issue.parent?.qaHeading ? issue.parent : issue.subIssues > 0 && issue.qaHeading ? issue : null
    )
    .find((issue) => issue !== null);

const slugList = (slugs: string[]) => (slugs.length ? slugs.map(code).join(', ') : 'none');

export const planFromWindow = (window: Window, draft: PlanDraft): Plan => {
  const version = window.to.replace(/^v/, '');
  const [, major, minor] = SEMVER.exec(version) ?? [];
  if (!major) {
    throw new Error(`The window ends at ${window.to}, which names no version.`);
  }
  const testedBy = (pr: number) =>
    draft.entries.filter((entry) => entry.prs.includes(pr)).map((entry) => entry.slug);

  const skipPrs = window.prs.filter(needsGroup);
  const tracked = new Map<string, number>();
  const groupOf = new Map(
    skipPrs.map((pr) => {
      const issue = trackingIssueOf(pr);
      if (issue) {
        tracked.set(`issue-${issue.number}`, issue.number);
      }
      return [pr.number, draft.groupOf[pr.number] ?? (issue ? `issue-${issue.number}` : null)];
    })
  );
  const usedGroups = new Set(groupOf.values());
  const groups = [
    ...draft.groups,
    ...[...tracked]
      .filter(
        ([slug]) => usedGroups.has(slug) && !draft.groups.some((group) => group.slug === slug)
      )
      .map(([slug, number]) => ({ slug, source: issueLink(number), decision: null })),
  ];
  const membersOf = (slug: string | null) =>
    skipPrs.filter((pr) => groupOf.get(pr.number) === slug).map((pr) => pr.number);

  const statusOf = new Map(window.prs.map((pr) => [pr.number, pr.status]));
  const groupable = new Set(skipPrs.map((pr) => pr.number));
  const misplaced = [
    ...Object.keys(draft.decisions)
      .filter((pr) => !['needed', 'undeclared'].includes(statusOf.get(Number(pr)) ?? ''))
      .map((pr) => `The draft decides #${pr}, which is no needed or undeclared PR of the window.`),
    ...Object.entries(draft.decisions).flatMap(([pr, decision]) => {
      const slugs = testedBy(Number(pr));
      if ('manual' in decision) {
        return [];
      }
      if ('none' in decision) {
        return slugs.length
          ? [`The draft gives #${pr} no QA, and the entries ${slugList(slugs)} list it.`]
          : [];
      }
      const same =
        slugs.length === decision.entries.length &&
        decision.entries.every((slug) => slugs.includes(slug));
      return same
        ? []
        : [
            `The draft decides #${pr} for ${slugList(decision.entries)}, and the entries that list it are ${slugList(slugs)}.`,
          ];
    }),
    ...Object.keys(draft.groupOf)
      .filter((pr) => !groupable.has(Number(pr)))
      .map((pr) => `The draft groups #${pr}, which is not marked qa:skip in the window.`),
    ...Object.entries(draft.groupOf)
      .filter(([, slug]) => !groups.some((group) => group.slug === slug))
      .map(
        ([pr, slug]) => `The draft groups #${pr} into \`${slug}\`, which is no group of the draft.`
      ),
  ];
  if (misplaced.length) {
    throw new Error(misplaced.join('\n'));
  }

  const manual = new Map<string, ManualRow>();
  const none = new Map<string, NoQaRow>();
  const add = <Row extends { prs: number[] }>(rows: Map<string, Row>, key: string, row: Row) =>
    rows.set(key, { ...row, prs: [...(rows.get(key)?.prs ?? []), ...row.prs] });
  for (const pr of window.prs) {
    if (!needsDecision(pr.status)) {
      continue;
    }
    const decision = draft.decisions[pr.number];
    if (decision && 'none' in decision) {
      add(none, decision.none, { reason: decision.none, prs: [pr.number] });
    } else if (decision && 'manual' in decision) {
      const { manual: check, why } = decision;
      add(manual, JSON.stringify([check, why]), { check, why, prs: [pr.number] });
    } else if (testedBy(pr.number).length === 0) {
      add(manual, '', { check: null, why: null, prs: [pr.number] });
    }
  }
  const ungrouped = membersOf(null);

  return Plan.parse({
    line: `${major}.${minor}`,
    version,
    start: { tag: window.from, sha: window.fromSha },
    end: { tag: window.to, sha: window.toSha },
    entriesPerRun: ENTRIES_PER_RUN,
    entries: draft.entries,
    manual: [...manual.values()],
    none: [...none.values()],
    groups: [
      ...groups.map((group) => ({ ...group, prs: membersOf(group.slug) })),
      ...(ungrouped.length ? [{ slug: null, prs: ungrouped }] : []),
    ],
    discovered: draft.discovered,
  });
};
