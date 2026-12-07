import { z } from 'zod';

import { PLANS_BRANCH } from './plan-push.ts';

// The Actions API names a run by the workflow that a person or a push started, not by the shared
// workflow that it calls.
const WORKFLOW_PATHS = [
  '.github/workflows/ecosystem-qa.yml',
  '.github/workflows/ecosystem-qa-static.yml',
];

// What the Actions API says about where a workflow run comes from.
export const RunOrigin = z.object({
  path: z.string(),
  event: z.string(),
  head_branch: z.string().nullable(),
});
export type RunOrigin = z.infer<typeof RunOrigin>;

// Return why the results of a run must not be collected, or nothing when the run can be trusted.
//
// Any run of the repository can upload an artifact named like a result, a pull request from a fork
// included, and the filing job pushes and files what the results say. So only a run of the two sweeps
// counts that needed write access to start: one started by hand on one of `branches`, or one that a
// push to the plans branch started.
export const untrustedBecause = (
  { path, event, head_branch }: RunOrigin,
  branches: string[]
): string | undefined => {
  if (!WORKFLOW_PATHS.includes(path)) {
    return `is a run of ${path}, not of ${WORKFLOW_PATHS.join(' or ')}`;
  }
  if (event === 'push') {
    return head_branch === PLANS_BRANCH
      ? undefined
      : `was started by a push to ${head_branch ?? 'no branch'}, not to ${PLANS_BRANCH}`;
  }
  if (event !== 'workflow_dispatch') {
    return `was started by a ${event} event, not by hand or by a push to ${PLANS_BRANCH}`;
  }
  return head_branch !== null && branches.includes(head_branch)
    ? undefined
    : `ran on ${head_branch ?? 'no branch'}, not on ${branches.join(' or ')}`;
};

// The artifacts of one workflow run, as the Actions API lists them.
const RunArtifacts = z.object({
  artifacts: z.array(z.object({ name: z.string(), created_at: z.string() })),
});
type RunArtifacts = z.infer<typeof RunArtifacts>;

// Every page of that listing as one: a whole sweep in one run can hold more artifacts than a page.
export const RunArtifactPages = z
  .array(RunArtifacts)
  .transform((pages): RunArtifacts => ({ artifacts: pages.flatMap((page) => page.artifacts) }));

// A run has no single age: after "Re-run failed jobs" it holds results of two attempts. So the age
// of a result is the upload of its own artifact, and of two artifacts with one name the newer one.
export const uploadedAt = ({ artifacts }: RunArtifacts, name: string): string | undefined =>
  artifacts
    .filter((artifact) => artifact.name === name)
    .map((artifact) => artifact.created_at)
    .toSorted()
    .at(-1);

// A result copied later replaces the one copied before it, so this order decides which result of a
// repo, OS and engine is collected: the one uploaded last, whatever order the runs were named in.
export const oldestFirst = <Result extends { uploadedAt: string }>(results: Result[]): Result[] =>
  results.toSorted((a, b) => Date.parse(a.uploadedAt) - Date.parse(b.uploadedAt));
