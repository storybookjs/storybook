import { createHash } from 'node:crypto';

import { type Plan, type PlanEntry, planCheckId } from './plan-schema.ts';
import type { CatalogEntry } from './schema.ts';

export const discoveredEntries = (plan: Plan): CatalogEntry[] =>
  plan.discovered.map((repo): CatalogEntry => ({
    id: repo.id,
    repo: repo.repo,
    ref: repo.commit,
    class: 'tier2',
    packageManager: repo.packageManager,
    storybookDir: repo.storybookDir,
    windows: false,
  }));

export const planHash = (content: string | Uint8Array): string =>
  createHash('sha256').update(content).digest('hex').slice(0, 12);

const STEP_PRS = /^((?:#[1-9]\d*, )*#[1-9]\d*): /;

/** Split a step into the PRs it starts with, as in `#36421, #36436: <text>`, and its text. */
export const readStep = (step: string): { prs: number[]; text: string } => {
  const match = STEP_PRS.exec(step);
  return match
    ? {
        prs: match[1]!.split(', ').map((pr) => Number(pr.slice(1))),
        text: step.slice(match[0].length),
      }
    : { prs: [], text: step };
};

// Where the run keeps a copy of the files that a probe added, inside its evidence directory.
export const probeCopyDir = (slug: string): string => `${slug}-added`;

export const isProbeCheck = (
  entries: Pick<PlanEntry, 'slug' | 'probe'>[] = [],
  checkId: string
): boolean =>
  entries.some(({ slug, probe }) => probe !== undefined && planCheckId(slug) === checkId);

export const renderPlanChecks = (entries: PlanEntry[], repo: string): string =>
  entries
    .map((entry) => {
      const { reason } = entry.repos.find(({ id }) => id === repo)!;
      return [
        `- \`${planCheckId(entry.slug)}\` (plan): ${entry.title}. Why this repo: ${reason}.`,
        ...(entry.probe === undefined
          ? []
          : [
              `  Probe: after the upgrade, add ${entry.probe}. Keep a copy of each added file, and a diff of each file you added a line to, in \`${probeCopyDir(entry.slug)}/\` in the evidence directory. Before the next check, remove the added files and restore each file you added a line to.`,
            ]),
        ...entry.steps.map((step, index) => `  ${index + 1}. ${step}`),
        `  Expected: ${entry.expected}`,
      ].join('\n');
    })
    .join('\n');

export const planBatches = (plan: Plan): number[] =>
  Array.from({ length: Math.max(0, ...plan.entries.map((entry) => entry.batch)) }, (_, i) => i + 1);

type PlanRun = { repo: string; part: number; entries: string[] };

export const planRuns = (plan: Plan, batch: number): PlanRun[] => {
  const slugsOfRepo = new Map<string, string[]>();
  for (const entry of plan.entries.filter((candidate) => candidate.batch === batch)) {
    for (const { id } of entry.repos) {
      slugsOfRepo.set(id, [...(slugsOfRepo.get(id) ?? []), entry.slug]);
    }
  }
  return [...slugsOfRepo].flatMap(([repo, slugs]) =>
    Array.from({ length: Math.ceil(slugs.length / plan.entriesPerRun) }, (_, index) => ({
      repo,
      part: index + 1,
      entries: slugs.slice(index * plan.entriesPerRun, (index + 1) * plan.entriesPerRun),
    }))
  );
};

export const USD_PER_RUN = 2.59;
