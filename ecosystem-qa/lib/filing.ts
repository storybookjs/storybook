import { cycleRef } from './cycle.ts';
import { fence } from './markdown.ts';
import {
  alreadyReported,
  combinationsOf,
  recordsEveryCombination,
  relatedLines,
  renderCommentBody,
  renderIssueBody,
} from './proposals.ts';
import type { CommentProposal, Cycle, EvidenceFile, FiledIssues, Proposal } from './schema.ts';

export const ASSETS_BRANCH = 'qa-assets';
// Well under GitHub's 100 MB push limit, and small enough that a release cycle's evidence does not
// turn the orphan branch into a download.
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;

export type FilingStep =
  | { kind: 'skip'; reason: string }
  | {
      kind: 'push-cycle';
      repo: string;
      branch: string;
      startSha: string;
      headSha: string;
      bundle: string;
    }
  | { kind: 'push-evidence'; assetDir: string; files: EvidenceFile[]; message: string }
  | { kind: 'create-issue'; title: string; body: string; milestone: string; labels: string[] }
  | { kind: 'comment'; issue: number; body: string };

interface FilingOptions {
  repo: string;
  // `assets` links evidence on the qa-assets branch of `repo`; `local` links the downloaded files.
  evidenceLinks: 'assets' | 'local';
  // The open issue that carries a finding of an issue proposal since the collect.
  filedAs?: number;
  // What the issue named by `filedAs` or by a comment proposal already says: its body and comments.
  existing?: string[];
}

const suppressedBecause = ({
  reason,
  existingIssue,
  sources,
}: Extract<Proposal, { kind: 'suppressed' }>): string => {
  switch (reason) {
    case 'known':
      return `#${existingIssue} is labelled qa:known`;
    case 'like-known':
      return `like #${existingIssue}, which is closed as not planned and labelled qa:known; to file it, remove existingIssue from its group in groups.json`;
    case 'fixed-later':
      return `fixed in #${existingIssue} after ${sources[0]!.version} was published`;
  }
};

const combinationList = (proposal: CommentProposal): string =>
  combinationsOf(proposal)
    .map(({ version, repo, os, engine }) => `${version} on ${repo} (${os}, ${engine})`)
    .join(', ');

// Return the ordered steps that file one proposal; a skip step is always the only step.
export const planFiling = (proposal: Proposal, options: FilingOptions): FilingStep[] => {
  if (proposal.kind === 'suppressed') {
    return [{ kind: 'skip', reason: suppressedBecause(proposal) }];
  }
  if (proposal.kind === 'skipped') {
    return [{ kind: 'skip', reason: `skipped by hand: ${proposal.reason}` }];
  }
  // The cycle ref is pushed for a comment too: its metadata names this run's head, and a "seen
  // again" on a new prerelease is when someone wants to fetch the upgraded state.
  const pushCycle = (cycle: Cycle) =>
    cycle.headSha && cycle.bundle
      ? [{ kind: 'push-cycle' as const, ...cycle, headSha: cycle.headSha, bundle: cycle.bundle }]
      : [];
  const commentSteps = (
    comment: CommentProposal,
    alreadyThere: string,
    repeated: string
  ): FilingStep[] => {
    const existing = options.existing ?? [];
    if (alreadyReported(comment, existing)) {
      return [{ kind: 'skip', reason: alreadyThere }];
    }
    if (recordsEveryCombination(comment, existing)) {
      return [{ kind: 'skip', reason: `${repeated}: ${combinationList(comment)}` }];
    }
    return [
      ...pushCycle(comment.cycle),
      { kind: 'comment', issue: comment.existingIssue, body: renderCommentBody(comment) },
    ];
  };
  const everyCombination = 'a sighting on every version, repo, system and engine it reports';
  if (proposal.kind === 'comment') {
    return commentSteps(
      proposal,
      `#${proposal.existingIssue} already has this sighting`,
      `repeat: #${proposal.existingIssue} already has ${everyCombination}`
    );
  }
  if (options.filedAs !== undefined) {
    // An issue that appeared since the collect may hold only some of the group, so what it lacks
    // is reported on it like any later sighting.
    return commentSteps(
      { ...proposal, kind: 'comment', existingIssue: options.filedAs },
      `already filed as #${options.filedAs}`,
      `already filed as #${options.filedAs}, which has ${everyCombination}`
    );
  }
  const { cycle, evidence, assetDir } = proposal;
  // A file over the cap stays out of the push, which would otherwise fail and take the issue with
  // it; the issue names it with its size, and the run artifact still holds it.
  const kept = evidence.filter((file) => file.bytes <= MAX_EVIDENCE_BYTES);
  const localPaths = new Map(kept.map((file) => [file.name, file.localPath]));
  const evidenceUrl = (name: string) =>
    !localPaths.has(name)
      ? null
      : options.evidenceLinks === 'local'
        ? localPaths.get(name)!
        : `https://raw.githubusercontent.com/${options.repo}/${ASSETS_BRANCH}/${assetDir}/${name}`;
  return [
    ...pushCycle(cycle),
    ...(kept.length > 0
      ? [
          {
            kind: 'push-evidence' as const,
            assetDir,
            files: kept,
            message: `qa: evidence for ${proposal.fingerprint}`,
          },
        ]
      : []),
    {
      kind: 'create-issue',
      title: proposal.title,
      body: renderIssueBody(proposal, evidenceUrl),
      milestone: proposal.milestone,
      labels: proposal.labels,
    },
  ];
};

export const describeStep = (step: FilingStep, repo: string): string => {
  switch (step.kind) {
    case 'skip':
      return `Skip: ${step.reason}.`;
    case 'push-cycle':
      return `Push \`${step.bundle}\` head ${step.headSha} to ${step.repo} as \`${cycleRef(step.branch)}\`.`;
    case 'push-evidence':
      return `Push ${step.files.map((file) => `\`${file.name}\``).join(', ')} to \`${ASSETS_BRANCH}/${step.assetDir}/\` of ${repo}.`;
    case 'create-issue':
      return `Create an issue in ${repo}, milestone ${step.milestone}, labels ${step.labels.map((label) => `\`${label}\``).join(', ')}.`;
    case 'comment':
      return `Comment on ${repo}#${step.issue}.`;
  }
};

export type KnownIssue = Pick<FilingOptions, 'filedAs' | 'existing'>;

// Whether a proposal to file something comes to nothing because the issue already says it all.
export const skipsReport = (proposal: Proposal, steps: FilingStep[]): boolean =>
  (proposal.kind === 'comment' || proposal.kind === 'issue') && steps[0]?.kind === 'skip';

export const renderDry = (proposal: Proposal, repo: string, known: KnownIssue = {}): string => {
  const steps = planFiling(proposal, { repo, evidenceLinks: 'local', ...known });
  const body = steps.flatMap((step) =>
    step.kind === 'create-issue' || step.kind === 'comment' ? [fence(step.body, 'markdown')] : []
  );
  // A suppressed group has no body, so without this a finding merged into it by mistake would
  // leave no trace in the dry run.
  const silenced =
    proposal.kind === 'suppressed' || proposal.kind === 'skipped' ? proposal.related : [];
  return [
    `<details><summary><b>${proposal.kind}</b>${skipsReport(proposal, steps) ? ', skipped' : ''} ${proposal.title} <code>${proposal.fingerprint}</code>${silenced.length > 0 ? ` and ${silenced.length} more` : ''}</summary>`,
    '',
    `Sources: ${proposal.sources.map((source) => `${source.repo} on ${source.os}/${source.engine}${source.fake ? ' (fake)' : ''} (\`${source.resultPath}\`)`).join(', ')}`,
    '',
    ...steps.map((step, index) => `${index + 1}. ${describeStep(step, repo)}`),
    '',
    ...relatedLines(silenced, 'Silenced with it:'),
    ...body.flatMap((block) => [block, '']),
    '</details>',
    '',
  ].join('\n');
};

// The grouping model's link alone silences these, so the dry run lists them where a reviewer
// cannot miss them, not only folded away with every other proposal.
export const renderLikeKnown = (proposals: Proposal[]): string => {
  const silenced = proposals.filter(
    (proposal): proposal is Extract<Proposal, { kind: 'suppressed' }> =>
      proposal.kind === 'suppressed' && proposal.reason === 'like-known'
  );
  if (silenced.length === 0) {
    return '';
  }
  return [
    '### Silenced as like a closed qa:known issue',
    '',
    'The grouping matched each of these groups to an issue closed as not planned with qa:known, so nothing is filed for them. Check that each is that issue; to file one, remove `existingIssue` from its group in groups.json.',
    '',
    '| Group | Repos | Issue | Members |',
    '| --- | --- | --- | --- |',
    ...silenced.map(({ title, fingerprint, sources, related, existingIssue }) => {
      const repos = [...new Set(sources.map((source) => source.repo))].join(', ');
      const members =
        related.map(({ checkId, title }) => `\`${checkId}\`: ${title}`).join('; ') || 'none';
      return `| ${cell(title)} \`${fingerprint}\` | ${repos} | #${existingIssue} | ${cell(members)} |`;
    }),
    '',
  ].join('\n');
};

export const missingPrerequisites = (
  proposals: Proposal[],
  existing: { openMilestones: string[]; labels: string[] }
): string[] => {
  const issues = proposals.filter((proposal) => proposal.kind === 'issue');
  const milestones = new Set(issues.map((issue) => issue.milestone));
  const labels = new Set(issues.flatMap((issue) => issue.labels));
  return [
    ...[...milestones]
      .filter((milestone) => !existing.openMilestones.includes(milestone))
      .map((milestone) => `milestone "${milestone}" does not exist or is closed`),
    ...[...labels]
      .filter((label) => !existing.labels.includes(label))
      .map((label) => `label "${label}" does not exist`),
  ];
};

export interface FilingOutcome {
  proposal: Proposal;
  state: 'done' | 'skipped' | 'failed';
  detail: string;
  // The issue that holds the finding of an issue proposal: the one it created, or the one it found
  // the finding filed as.
  issue?: number;
}

export const filedIssues = (outcomes: FilingOutcome[]): FiledIssues =>
  Object.fromEntries(
    outcomes.flatMap(({ proposal, issue }) =>
      issue === undefined ? [] : [[proposal.fingerprint, issue]]
    )
  );

// `gh issue create` prints the URL of the issue it created.
export const createdIssue = (printed: string): number | undefined => {
  const number = /\/issues\/(\d+)$/.exec(printed)?.[1];
  return number === undefined ? undefined : Number(number);
};

const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

export const renderFilingReport = (outcomes: FilingOutcome[]): string => {
  const failed = outcomes.filter((outcome) => outcome.state === 'failed').length;
  return [
    '## Ecosystem QA filing',
    '',
    `${outcomes.length} proposals, ${failed} failed.`,
    '',
    '| Fingerprint | Kind | Title | Result |',
    '| --- | --- | --- | --- |',
    ...outcomes.map(
      ({ proposal, state, detail }) =>
        `| \`${proposal.fingerprint}\` | ${proposal.kind} | ${cell(proposal.title)} | ${state}: ${cell(detail)} |`
    ),
    '',
  ].join('\n');
};
