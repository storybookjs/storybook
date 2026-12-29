import { asIssue, RUN_URL, single } from './fixtures.ts';
import { type FindingGroup, toProposal } from './proposals.ts';

export const OPTIONS = { runUrl: RUN_URL };

export const issueFor = (group: FindingGroup | undefined) =>
  asIssue(toProposal(single(group), [], OPTIONS));

export const byName = (name: string) => `https://assets.example/${name}`;
