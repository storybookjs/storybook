import './lib/installed.ts';

import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import { collectedTarget } from './lib/target.ts';
import { listQaIssues, releasePublishedAt, storybookCommit } from './lib/github.ts';
import { clusterFindings, identityGrouping } from './lib/grouping.ts';
import { CHECKOUT_GUIDE } from './lib/migration-guide.ts';
import { readConfirmations, withConfirmations } from './lib/confirm.ts';
import { readPlanScope } from './lib/plan-scope.ts';
import { loadFindingGroups, QA_LABEL, toProposal } from './lib/proposals.ts';
import { upgraded } from './lib/results.ts';
import { CheckResult, Grouping, type Proposal } from './lib/schema.ts';

const HELP = `Usage: node ecosystem-qa/collect.ts --results <dir> --version <storybook version> [--build <full SHA>] --out <proposals.json> --repo <owner/name> [--run-url <url>] [--groups <groups.json> [--unreviewed-grouping]] [--plan <file> --batch <n> [--tier <tier>]]

Reads the result.json of every catalog repo, os and engine under --results, either from a downloaded
artifact (<results>/qa-result-<id>-<os>-<engine>/<id>/<os>/<engine>) or from a local run
(<results>/<id>/<os>/<engine>), and each part-<n> of a plan run below them. Merges findings by
fingerprint, lists the issues of --repo that carry the internal-qa label with gh, and writes one
proposal per group to --out.
--version is the version the cycle ran; a record that names another version is ignored.
--build is the full SHA of the build that the cycle ran in place of a release, whose version is
--version; only the records of that build count then, and without it no record of a build counts.
--run-url defaults to this GitHub Actions run, or "local" outside Actions.
--groups merges fingerprints that share a root cause into one proposal, led by each group's first
member and optionally matched to an existing issue by similarity; without it each fingerprint is its
own group. Every fingerprint of this collect must be in exactly one group.
A group linked to an issue closed as not planned with qa:known is suppressed as like-known.
--unreviewed-grouping says that the model made --groups in the run that files these proposals, so
no person reviewed its links: such a group then becomes a new issue that names the closed one.
--confirmations takes the confirmations.json of an earlier confirm-findings.ts of the same version, so a
finding it holds is not replayed again. A file that does not exist counts as empty.
--plan and --batch collect the runs of one batch of a QA plan, which ran the tier --tier (default:
gate): its discovered repos load with the catalog. A record is ignored with a warning when it ran
another plan, batch or tier, when the batch has no run of its repo and part, or when it reports a
check that is neither in that tier nor a plan check of its part. Without --plan a record of a plan
run is ignored too.
An issue body names the plan entry of a plan check and links its PRs, as the plan file has them.
Each result prints its plan checks by state.`;

const { values } = parseArgs({
  options: {
    results: { type: 'string' },
    version: { type: 'string' },
    build: { type: 'string' },
    out: { type: 'string' },
    repo: { type: 'string' },
    'run-url': { type: 'string' },
    groups: { type: 'string' },
    'unreviewed-grouping': { type: 'boolean', default: false },
    confirmations: { type: 'string' },
    plan: { type: 'string' },
    batch: { type: 'string' },
    tier: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
const { results, version, out, repo } = values;
if (!results || !version || !out || !repo) {
  console.error(`Missing one of --results, --version, --out, --repo.\n\n${HELP}`);
  process.exit(1);
}
const target = collectedTarget(version, values.build);
const scope = readPlanScope(values);

const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
const runUrl =
  values['run-url'] ??
  (GITHUB_RUN_ID
    ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
    : 'local');

const { loaded, groups } = loadFindingGroups(results, target, scope);
const issues = listQaIssues(repo, QA_LABEL);
// A build holds every fix merged before its commit, whatever release its version names.
const publishedAt = target.build
  ? storybookCommit(target.build).commit.committer.date
  : releasePublishedAt(repo, version);
console.log(
  publishedAt
    ? `${target.build ? `The build of ${target.build} was committed` : `${version} was published`} at ${publishedAt}; an issue closed as completed after that counts as known.`
    : `${repo} has no release v${version}, so a bug fixed after it is filed again.`
);
const parsed = values.groups
  ? Grouping.safeParse(JSON.parse(readFileSync(values.groups, 'utf8')))
  : { success: true as const, data: identityGrouping(groups.map((group) => group.fingerprint)) };
if (!parsed.success) {
  console.error(`${values.groups} is not a grouping:\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}
const clustering = clusterFindings(groups, parsed.data, issues);
if ('problems' in clustering) {
  console.error(
    `${values.groups} does not fit this collect:\n${clustering.problems.map((problem) => `- ${problem}`).join('\n')}`
  );
  process.exit(1);
}
const proposals = withConfirmations(
  clustering.clusters.map((cluster) =>
    toProposal(cluster, issues, {
      runUrl,
      publishedAt,
      plan: scope?.plan,
      unreviewedGrouping: values['unreviewed-grouping'],
    })
  ),
  values.confirmations ? readConfirmations(values.confirmations, target) : {}
);
writeFileSync(out, `${JSON.stringify(proposals, null, 2)}\n`);

for (const { result, resultPath } of loaded) {
  const failed = result.checks.filter((check) => check.state === 'fail').map((check) => check.id);
  console.log(
    `${resultPath}: ${result.status}, ${result.checks.length} checks, failed: ${failed.join(', ') || 'none'}${upgraded(result) ? '' : ', not upgraded'}${result.migrationGuide === CHECKOUT_GUIDE ? ', judged against the migration guide of the checkout' : ''}`
  );
  const planChecks = result.checks.filter((check) => check.id.startsWith('plan.'));
  const states = CheckResult.shape.state.options.flatMap((state) => {
    const ids = planChecks.filter((check) => check.state === state).map((check) => check.id);
    return ids.length > 0 ? [`${state} ${ids.join(', ')}`] : [];
  });
  if (states.length > 0) {
    console.log(`  plan checks: ${states.join('; ')}`);
  }
}
const targetOf = (proposal: Proposal): string => {
  switch (proposal.kind) {
    case 'issue':
      return '';
    case 'comment':
      return `${proposal.reason ? ` (${proposal.reason})` : ''} #${proposal.existingIssue}`;
    case 'suppressed':
      return ` (${proposal.reason}) #${proposal.existingIssue}`;
    case 'skipped':
      return ` (${proposal.reason})`;
  }
};
for (const proposal of proposals) {
  const more = proposal.related.length > 0 ? ` (+${proposal.related.length} more)` : '';
  console.log(
    `${proposal.kind}${targetOf(proposal)} ${proposal.fingerprint} ${proposal.title}${more}`
  );
}
console.log(`${loaded.length} results, ${proposals.length} proposals written to ${out}`);
