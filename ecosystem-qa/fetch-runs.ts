import './lib/installed.ts';

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';

import { join } from 'pathe';

import { loadEntries } from './lib/catalog.ts';
import {
  oldestFirst,
  RunArtifactPages,
  RunOrigin,
  untrustedBecause,
  uploadedAt,
} from './lib/earlier-runs.ts';
import { ghParse } from './lib/github.ts';
import { PLANS_BRANCH } from './lib/plan-push.ts';
import { readPlanScope } from './lib/plan-scope.ts';
import { downloadedRuns } from './lib/results.ts';
import { Confirmations } from './lib/schema.ts';

const CONFIRMATIONS = 'qa-confirmations';

const HELP = `Usage: node ecosystem-qa/fetch-runs.ts --out <results dir> --runs <run id>[,<run id>...] --branches <branch>[,<branch>...] [--plan <file> --batch <n>]

Downloads the qa-result-* artifacts of earlier runs of the static sweep or the plan sweep with gh, from the
repository in GH_REPO, and writes each catalog repo, OS, engine and part they hold to
<out>/<id>/<os>/<engine>, or <out>/<id>/<os>/<engine>/part-<n> for a part of a plan run, where
collect.ts reads a local run. Where two runs hold the same repo, OS, engine and part, the result
that was uploaded last wins, whatever the order of --runs.
Writes what confirm-findings.ts decided in those runs to <out>/confirmations.json.
Takes only runs of the two sweeps that were started by hand on one of --branches or by a push to
qa/plans, and downloads nothing when one of the ids is anything else. Writes nothing when one of the runs holds no result it
can read.
--plan and --batch take the discovered repos of the plan as well; collect.ts with the same flags
decides which records belong to the batch.`;

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    runs: { type: 'string' },
    branches: { type: 'string' },
    plan: { type: 'string' },
    batch: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
const { out, runs, branches } = values;
if (!out || !runs || !branches) {
  console.error(`Missing one of --out, --runs, --branches.\n\n${HELP}`);
  process.exit(1);
}
const scope = readPlanScope(values);
const runIds = runs.split(',');
const invalid = runIds.filter((id) => !/^\d+$/.test(id));
if (invalid.length > 0) {
  console.error(`A run id is digits only: ${invalid.join(', ')}`);
  process.exit(1);
}

const problems = runIds.flatMap((id) => {
  const problem = untrustedBecause(
    ghParse(RunOrigin, ['api', `repos/{owner}/{repo}/actions/runs/${id}`]),
    branches.split(',')
  );
  return problem ? [`run ${id} ${problem}`] : [];
});
if (problems.length > 0) {
  console.error(
    [
      'Nothing was downloaded:',
      ...problems.map((problem) => `- ${problem}`),
      `Only a run of the static sweep or the plan sweep that was started by hand on ${branches.split(',').join(' or ')}, or by a push to ${PLANS_BRANCH}, is collected.`,
      'A sweep that ran on another branch has to be collected from that branch, so file it before the branch is merged.',
    ].join('\n')
  );
  process.exit(1);
}

const catalog = loadEntries(scope?.plan);
const downloads: string[] = [];
let unread: string[] = [];
try {
  const fetched = runIds.map((id) => {
    const download = mkdtempSync(join(tmpdir(), `qa-run-${id}-`));
    downloads.push(download);
    execFileSync(
      'gh',
      [
        'run',
        'download',
        id,
        '--pattern',
        'qa-result-*',
        '--pattern',
        CONFIRMATIONS,
        '--dir',
        download,
      ],
      {
        stdio: 'inherit',
      }
    );
    const listing = ghParse(RunArtifactPages, [
      'api',
      '--paginate',
      '--slurp',
      `repos/{owner}/{repo}/actions/runs/${id}/artifacts?per_page=100`,
    ]);
    const confirmed = join(download, CONFIRMATIONS, 'confirmations.json');
    return {
      id,
      confirmations: existsSync(confirmed)
        ? Confirmations.parse(JSON.parse(readFileSync(confirmed, 'utf8')))
        : {},
      results: downloadedRuns(download, out, catalog).map((result) => {
        const uploaded = uploadedAt(listing, result.artifact);
        if (!uploaded) {
          throw new Error(`Run ${id} lists no artifact ${result.artifact}.`);
        }
        return { ...result, id, uploadedAt: uploaded };
      }),
    };
  });
  unread = fetched.filter(({ results }) => results.length === 0).map(({ id }) => id);
  if (unread.length === 0) {
    const parentsBeforeParts = (a: { to: string }, b: { to: string }) => a.to.length - b.to.length;
    const inOrder = oldestFirst(fetched.flatMap(({ results }) => results)).toSorted(
      parentsBeforeParts
    );
    for (const { from, to, label, id } of inOrder) {
      rmSync(to, { recursive: true, force: true });
      cpSync(from, to, { recursive: true });
      console.log(`${label} from run ${id}`);
    }
    writeFileSync(
      join(out, 'confirmations.json'),
      JSON.stringify(Object.assign({}, ...fetched.map(({ confirmations }) => confirmations)))
    );
  }
} finally {
  for (const download of downloads) {
    rmSync(download, { recursive: true, force: true });
  }
}
if (unread.length > 0) {
  console.error(
    `Nothing was collected: no result could be read from ${unread.map((id) => `run ${id}`).join(', ')}.\nThat is a run whose agent jobs wrote no result.json, or a run from before the result artifacts carried the repo id. Leave it out, or collect it from a commit before that change.`
  );
  process.exit(1);
}
