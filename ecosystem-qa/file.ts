import './lib/installed.ts';

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';

import { dirname, join, resolve } from 'pathe';
import { z } from 'zod';

import {
  ASSETS_BRANCH,
  createdIssue,
  describeStep,
  filedIssues,
  missingPrerequisites,
  planFiling,
  renderDry,
  renderFilingReport,
  renderLikeKnown,
  skipsReport,
  type FilingOutcome,
  type FilingStep,
  type KnownIssue,
} from './lib/filing.ts';
import { VERDICT_LABELS, withConfirmations } from './lib/confirm.ts';
import { cycleRef } from './lib/cycle.ts';
import { fail } from './lib/fail.ts';
import { listQaIssues, listRunArtifacts, ghText, pages } from './lib/github.ts';
import { readPlanScope } from './lib/plan-scope.ts';
import { copyRedacted } from './lib/redact.ts';
import { hitsFor, openHit, QA_LABEL, writtenOn, type QaIssue } from './lib/proposals.ts';
import { pushTokenEnv } from './lib/push-targets.ts';
import { Confirmations, Proposal } from './lib/schema.ts';
import { collectedTarget } from './lib/target.ts';
import { writeStepSummary } from './lib/step-summary.ts';
import {
  collectOf,
  dryFiling,
  PlannedMatrix,
  resultsExpireOn,
  type Collect,
} from './lib/tracking.ts';

const HELP = `Usage: node ecosystem-qa/file.ts --proposals <proposals.json> --repo <owner/name> [--confirmations <confirmations.json>] [--filed <filed.json>] [--dry [--version <version> [--build <full SHA>]] [--from-runs <run id>[,...]] [--run-id <run id>] [--groups <groups.json>] [--plan <file> --batch <n> --planned <matrix>]]

--dry writes each proposal to $GITHUB_STEP_SUMMARY (stdout when unset) and changes nothing. It
reads the internal-qa issues with gh, so it shows what filing now would do, skips included.
It also prints the dispatch that files these proposals from the same results on the branch
$GITHUB_REF_NAME, and the day their result artifacts expire: the runs are --from-runs, else
--run-id, and without either the results are local and no dispatch can file them. The dispatch
repeats --version, or --build in its place, and the grouping of --groups, the groups.json that the collect used, unless it is
too large to pass, and for a batch of a QA plan also the plan, batch, hash and engines of
--planned, the same dispatch that the comment of the batch prints.
Without --dry it checks that the milestones and labels exist, then for each proposal pushes the
cycle branch to the catalog repo with the push token of that repo's org, pushes evidence to the
qa-assets branch of --repo and creates the issue or comment with GH_TOKEN. A failed proposal does
not stop the others; the filed and failed table goes to the Step Summary and the exit code is 1 if
any failed. --filed writes the issue that each issue proposal created or was found filed as, for
track.ts --filed.
--confirmations adds what confirm-findings.ts decided to each issue proposal: its result in the body
and its label, which is created when the repository lacks it. A file that does not exist counts as
empty, so a confirm job that failed does not stop the filing.
An issue counts as already filed only while it is open and carries the internal-qa label.
Rerunning is safe: an issue it already created, an identical comment and pushed evidence are
skipped. When an open issue with one of a proposal's fingerprints appeared after the collect, what
that issue lacks goes on it as a comment and no second issue is created. A comment is skipped as a
repeat when the issue already has a sighting on every Storybook version, repo, system and engine
that the comment reports.`;

const EVIDENCE_PUSH_ATTEMPTS = 3;

const { values } = parseArgs({
  options: {
    proposals: { type: 'string' },
    confirmations: { type: 'string' },
    repo: { type: 'string' },
    dry: { type: 'boolean', default: false },
    version: { type: 'string' },
    build: { type: 'string' },
    'from-runs': { type: 'string' },
    'run-id': { type: 'string' },
    groups: { type: 'string' },
    plan: { type: 'string' },
    batch: { type: 'string' },
    planned: { type: 'string' },
    filed: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (!values.proposals || !values.repo) {
  console.error(`Missing --proposals or --repo.\n\n${HELP}`);
  process.exit(1);
}
const repo = values.repo;
const proposals = withConfirmations(
  z.array(Proposal).parse(JSON.parse(readFileSync(values.proposals, 'utf8'))),
  values.confirmations && existsSync(values.confirmations)
    ? Confirmations.parse(JSON.parse(readFileSync(values.confirmations, 'utf8')))
    : {}
);

// The token travels in git's config environment, never in argv: a failed command's error message
// repeats the argv, and the job log is public. Actions masks a secret only in the form it was
// stored, so the encoded form is registered as a mask too.
const authHeader = (token: string) =>
  `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`;

const git = (cwd: string, args: string[], token?: string) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    env: token
      ? {
          ...process.env,
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
          GIT_CONFIG_VALUE_0: authHeader(token),
        }
      : process.env,
  }).trim();

const requireToken = (name: string) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set.`);
  }
  if (process.env.GITHUB_ACTIONS) {
    console.log(`::add-mask::${authHeader(value).slice('AUTHORIZATION: basic '.length)}`);
  }
  return value;
};

const writeBody = (body: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'qa-body-')), 'body.md');
  writeFileSync(file, body);
  return file;
};

const pushCycle = (step: Extract<FilingStep, { kind: 'push-cycle' }>) => {
  const token = requireToken(pushTokenEnv(step.repo));
  const dir = mkdtempSync(join(tmpdir(), 'qa-cycle-'));
  const remote = `https://github.com/${step.repo}`;
  git(dir, ['init', '--quiet']);
  git(dir, ['fetch', '--quiet', '--depth', '1', remote, step.startSha], token);
  git(dir, ['fetch', '--quiet', resolve(step.bundle), 'refs/heads/*:refs/bundle/*']);
  git(dir, ['push', '--quiet', remote, `${step.headSha}:${cycleRef(step.branch)}`], token);
};

// Another filing job can move qa-assets between our fetch and push, so a rejected push starts over
// from the new tip.
const pushEvidence = (step: Extract<FilingStep, { kind: 'push-evidence' }>): void => {
  for (let attempt = 1; ; attempt++) {
    try {
      return commitEvidence(step);
    } catch (error) {
      if (attempt === EVIDENCE_PUSH_ATTEMPTS) {
        throw error;
      }
      console.warn(`Evidence push attempt ${attempt} failed, retrying from the new tip.`);
    }
  }
};

const commitEvidence = (step: Extract<FilingStep, { kind: 'push-evidence' }>) => {
  const token = requireToken('GH_TOKEN');
  const dir = mkdtempSync(join(tmpdir(), 'qa-assets-'));
  const remote = `https://github.com/${repo}`;
  git(dir, ['init', '--quiet']);
  if (git(dir, ['ls-remote', '--heads', remote, ASSETS_BRANCH], token) !== '') {
    git(dir, ['fetch', '--quiet', '--depth', '1', remote, ASSETS_BRANCH], token);
    git(dir, ['checkout', '--quiet', '-B', ASSETS_BRANCH, 'FETCH_HEAD']);
  } else {
    git(dir, ['checkout', '--quiet', '--orphan', ASSETS_BRANCH]);
  }
  for (const file of step.files) {
    const target = join(dir, step.assetDir, file.name);
    mkdirSync(dirname(target), { recursive: true });
    copyRedacted(resolve(file.localPath), target);
  }
  git(dir, ['add', '--all']);
  if (git(dir, ['status', '--porcelain']) === '') {
    return;
  }
  git(dir, [
    '-c',
    'user.name=Storybook Ecosystem QA',
    '-c',
    'user.email=ecosystem-qa@storybook.js.org',
    'commit',
    '--quiet',
    '-m',
    step.message,
  ]);
  git(dir, ['push', '--quiet', remote, `HEAD:refs/heads/${ASSETS_BRANCH}`], token);
};

const runStep = (step: FilingStep): string | undefined => {
  switch (step.kind) {
    case 'skip':
      return step.reason;
    case 'push-cycle':
      pushCycle(step);
      return undefined;
    case 'push-evidence':
      pushEvidence(step);
      return undefined;
    case 'create-issue':
      return ghText([
        'issue',
        'create',
        '--repo',
        repo,
        '--title',
        step.title,
        '--body-file',
        writeBody(step.body),
        '--milestone',
        step.milestone,
        ...step.labels.flatMap((label) => ['--label', label]),
      ]).trim();
    case 'comment':
      return ghText([
        'issue',
        'comment',
        String(step.issue),
        '--repo',
        repo,
        '--body-file',
        writeBody(step.body),
      ]).trim();
  }
};

const firstLine = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n')[0]!.slice(0, 160);

const reportedOn = (proposal: Proposal, issues: QaIssue[]): QaIssue | undefined => {
  if (proposal.kind === 'issue') {
    return openHit(
      hitsFor(issues, [
        proposal.fingerprint,
        ...proposal.related.map((related) => related.fingerprint),
      ]).map((hit) => hit.issue)
    );
  }
  return proposal.kind === 'comment'
    ? issues.find((issue) => issue.number === proposal.existingIssue)
    : undefined;
};

const knownIssue = (proposal: Proposal, issues: QaIssue[]): KnownIssue => {
  const target = reportedOn(proposal, issues);
  return {
    ...(proposal.kind === 'issue' && target ? { filedAs: target.number } : {}),
    existing: target ? writtenOn(target) : [],
  };
};

const fileProposal = (proposal: Proposal, issues: QaIssue[]): FilingOutcome => {
  const known = knownIssue(proposal, issues);
  const steps = planFiling(proposal, { repo, evidenceLinks: 'assets', ...known });
  let detail = '';
  let issue = known.filedAs;
  for (const step of steps) {
    console.log(`${proposal.fingerprint}: ${describeStep(step, repo)}`);
    try {
      detail = runStep(step) ?? detail;
    } catch (error) {
      throw new Error(`${step.kind}: ${firstLine(error)}`, { cause: error });
    }
    if (step.kind === 'create-issue') {
      issue = createdIssue(detail);
    }
  }
  return { proposal, state: steps[0]?.kind === 'skip' ? 'skipped' : 'done', detail, issue };
};

const createVerdictLabels = (existing: string[]): string[] => {
  const used = new Set(
    proposals.flatMap((proposal) => (proposal.kind === 'issue' ? proposal.labels : []))
  );
  return Object.values(VERDICT_LABELS)
    .filter(({ name }) => used.has(name) && !existing.includes(name))
    .map(({ name, description }) => {
      ghText([
        'label',
        'create',
        name,
        '--repo',
        repo,
        '--color',
        'c5def5',
        '--description',
        description,
      ]);
      return name;
    });
};

const checkPrerequisites = () => {
  if (!proposals.some((proposal) => proposal.kind === 'issue')) {
    return;
  }
  const labels = pages(z.object({ name: z.string() }), `repos/${repo}/labels`).map(
    (label) => label.name
  );
  const problems = missingPrerequisites(proposals, {
    openMilestones: pages(
      z.object({ title: z.string() }),
      `repos/${repo}/milestones?state=open`
    ).map((milestone) => milestone.title),
    labels: [...labels, ...createVerdictLabels(labels)],
  });
  if (problems.length > 0) {
    console.error(`Nothing was filed. In ${repo}: ${problems.join('; ')}.`);
    process.exit(1);
  }
};

const dryCollect = (): Collect => {
  const scope = readPlanScope(values);
  if (scope && !values.planned) {
    fail(`--plan needs --planned.\n\n${HELP}`, { annotate: false });
  }
  const collect = collectOf({
    ref: process.env.GITHUB_REF_NAME ?? '',
    ...(values.version ? collectedTarget(values.version, values.build) : { version: '' }),
    fromRuns: values['from-runs'],
    runId: values['run-id'],
    groups:
      values.groups && existsSync(values.groups) ? readFileSync(values.groups, 'utf8') : undefined,
    plan: scope && {
      scope,
      planned: PlannedMatrix.parse(JSON.parse(values.planned!)).include,
    },
  });
  if (collect.runs.length > 0 && (!collect.ref || !collect.version)) {
    fail('A dispatch that files workflow runs needs --version and the branch in GITHUB_REF_NAME.', {
      annotate: false,
    });
  }
  return collect;
};

if (values.dry) {
  const collect = dryCollect();
  const expiresOn = resultsExpireOn(collect.runs.flatMap((id) => listRunArtifacts(repo, id)));
  const counts = ['issue', 'comment', 'suppressed', 'skipped']
    .map((kind) => `${proposals.filter((proposal) => proposal.kind === kind).length} ${kind}`)
    .join(', ');
  const issues = listQaIssues(repo, QA_LABEL);
  const known = proposals.map((proposal) => knownIssue(proposal, issues));
  const reports = proposals.filter(({ kind }) => kind === 'issue' || kind === 'comment').length;
  const skipped = proposals.filter((proposal, index) =>
    skipsReport(proposal, planFiling(proposal, { repo, evidenceLinks: 'local', ...known[index] }))
  ).length;
  writeStepSummary(
    [
      '## Ecosystem QA proposals (dry run, nothing was filed)',
      '',
      `${proposals.length} proposals: ${counts}.`,
      `Filing now would skip ${skipped} of the ${reports} issues and comments, each with its reason below.`,
      '',
      dryFiling(collect, expiresOn),
      '',
      renderLikeKnown(proposals),
      ...proposals.map((proposal, index) => renderDry(proposal, repo, known[index])),
    ].join('\n')
  );
} else {
  checkPrerequisites();
  const issues = listQaIssues(repo, QA_LABEL);
  const outcomes = proposals.map((proposal): FilingOutcome => {
    try {
      return fileProposal(proposal, issues);
    } catch (error) {
      console.error(`${proposal.fingerprint} failed:`, error);
      return { proposal, state: 'failed', detail: firstLine(error) };
    }
  });
  if (values.filed) {
    writeFileSync(values.filed, JSON.stringify(filedIssues(outcomes)));
  }
  writeStepSummary(renderFilingReport(outcomes));
  process.exitCode = outcomes.some((outcome) => outcome.state === 'failed') ? 1 : 0;
}
