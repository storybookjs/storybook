import { cycleRepo } from './cycle.ts';
import { inlineTitle } from './markdown.ts';
import type { Project } from './replay.ts';
import {
  Verdict,
  type CatalogEntry,
  type Confirmations,
  type IssueProposal,
  type Proposal,
} from './schema.ts';

export type Replayable = IssueProposal & { replay: NonNullable<IssueProposal['replay']> };

interface Left {
  title: string;
  reason: string;
}

// Put the findings that start from the same project, commit and variables together, because they
// share the slow part: the install and the two upgrades.
export const groupByProject = (
  proposals: Proposal[],
  entries: CatalogEntry[]
): { projects: { project: Project; findings: Replayable[] }[]; left: Left[] } => {
  const projects = new Map<string, { project: Project; findings: Replayable[] }>();
  const left: Left[] = [];
  for (const proposal of proposals) {
    if (proposal.kind !== 'issue' || proposal.confirmation) {
      continue;
    }
    const { replay, cycle, title } = proposal;
    if (!replay) {
      left.push({ title, reason: 'the agent wrote no replay script on Linux' });
      continue;
    }
    const entry = entries.find(({ id }) => id === replay.entry);
    if (!entry || cycleRepo(entry) !== cycle.repo) {
      left.push({ title, reason: `the catalog has no ${replay.entry} in ${cycle.repo}` });
      continue;
    }
    const project = { entry, commit: cycle.startSha, env: replay.env.toSorted() };
    const key = JSON.stringify([entry.id, project.commit, project.env]);
    const group = projects.get(key) ?? { project, findings: [] };
    group.findings.push({ ...proposal, replay });
    projects.set(key, group);
  }
  return { projects: [...projects.values()], left };
};

const cell = (text: string) => inlineTitle(text).replaceAll('|', '\\|');

export const renderConfirmations = (
  proposals: Proposal[],
  confirmations: Confirmations,
  left: Left[]
): string => {
  const rows = proposals.flatMap(({ fingerprint, title, sources }) => {
    const confirmation = confirmations[fingerprint];
    return confirmation ? [{ title, repo: sources[0]!.repo, ...confirmation }] : [];
  });
  const order = Verdict.options;
  rows.sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict));
  return [
    '## Ecosystem QA confirmations',
    '',
    ...(rows.length > 0
      ? [
          `Each finding was replayed once on the version under test and once on ${rows[0]!.control.version}.`,
          '',
          '| Verdict | Finding | Repo | Reason |',
          '| --- | --- | --- | --- |',
          ...rows.map(
            ({ verdict, title, repo, reason }) =>
              `| ${verdict === 'regression' ? '🚨 **regression**' : verdict} | ${cell(title)} | ${repo} | ${cell(reason)} |`
          ),
        ]
      : ['No finding was replayed.']),
    '',
    ...(left.length > 0
      ? [
          'Not replayed:',
          '',
          ...left.map(({ title, reason }) => `- ${inlineTitle(title)}: ${reason}`),
          '',
        ]
      : []),
  ].join('\n');
};
