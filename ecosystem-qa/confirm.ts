import './lib/installed.ts';

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { join, resolve } from 'pathe';

import { loadEntries } from './lib/catalog.ts';
import { symptomsOf } from './lib/confirm.ts';
import { confirmationLines } from './lib/confirm-report.ts';
import { cycleRepo, versionLine } from './lib/cycle.ts';
import { fail } from './lib/fail.ts';
import { investigate } from './lib/investigate.ts';
import { confirmFinding, prepareProject, removeAll, removeAllOnSignal } from './lib/replay.ts';
import type { CatalogEntry } from './lib/schema.ts';
import { resolveBuild, type Target } from './lib/target.ts';

const REGRESSION_EXIT = 3;

const HELP = `Usage: node ecosystem-qa/confirm.ts --repo <catalog id> (--version <version> | --build <commit>) --control <stable version> --script <file> --title <text> --out <empty dir> [options]

Replays one finding on the version under test and on the last stable version, and says whether it is
a regression. No agent runs: the script decides each replay, and the harness decides the verdict.

Each version gets its own container: the project at the catalog commit, installed and upgraded once.
Every replay starts a fresh container from that state, so no replay sees what another one left.

The script runs with bash in the Storybook directory of the upgraded project, whose upgrade is the last
commit. The log of the upgrade is at $UPGRADE_LOG, its exit status in $UPGRADE_EXIT and the evidence tools,
such as shot.mjs, in $QA_TOOLS. The last line it prints in one of these
forms is its answer, and its exit status is ignored:
  qa-confirm: good                  the expected outcome
  qa-confirm: bad <symptom>         the outcome that the finding reports
  qa-confirm: untestable <reason>   this version cannot answer, such as when it lacks the feature

Verdicts:
  regression     fails in every replay on the version under test, passes in every one on the control
  pre-existing   fails the same way in every replay on both
  unconfirmed    does not fail the same way in every replay on the version under test
  undecided      one of the versions could not be tested, or the control fails in another way

Options:
  --runs <n>            Replays on each version (default: 3)
  --env <NAME=value>    A variable for the upgrade and the replays on both versions; repeatable
  --minutes <n>         Limit of one replay (default: 10)
  --image <name>        Docker image (default: sb-ecosystem-qa)

Writes <out>/confirm.json, <out>/report.md and the logs of each version. A regression comes with the
PRs that only the version under test has and the issues that look related, and exits ${REGRESSION_EXIT}.
Every other verdict exits 0, and an error exits 1.`;

const QA_DIR = fileURLToPath(new URL('.', import.meta.url));

const wholeNumber = (flag: string, value: string): number =>
  /^[1-9]\d*$/.test(value) ? Number(value) : fail(`${flag} must be a whole number from 1.`);

const parseRequest = async () => {
  const { values } = parseArgs({
    options: {
      repo: { type: 'string' },
      version: { type: 'string' },
      build: { type: 'string' },
      control: { type: 'string' },
      script: { type: 'string' },
      title: { type: 'string' },
      out: { type: 'string' },
      runs: { type: 'string', default: '3' },
      minutes: { type: 'string', default: '10' },
      env: { type: 'string', multiple: true, default: [] },
      image: { type: 'string', default: 'sb-ecosystem-qa' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }
  const { repo, control, script, title, out } = values;
  if (!repo || !control || !script || !title || !out || !values.version === !values.build) {
    return fail(
      'Pass --repo, --control, --script, --title, --out, and one of --version and --build.',
      { help: HELP }
    );
  }
  const entry = loadEntries().find(({ id }) => id === repo) ?? fail(`No catalog entry "${repo}".`);
  if (!existsSync(script)) {
    return fail(`${script} does not exist.`);
  }
  const badEnv = values.env.find((pair) => !/^\w+=/.test(pair));
  if (badEnv) {
    return fail(`--env takes NAME=value, found "${badEnv}".`);
  }
  const outDir = resolve(out);
  if (existsSync(outDir) && readdirSync(outDir).length > 0) {
    return fail(`${outDir} is not empty. Delete it or pass another --out.`);
  }
  const candidate = await (async (): Promise<Target> => {
    if (!values.build) {
      return { version: values.version! };
    }
    const found = await resolveBuild(values.build);
    return 'refusal' in found
      ? fail(found.refusal)
      : { version: found.version, build: found.commit };
  })();
  try {
    versionLine(candidate.version);
    versionLine(control);
  } catch (error) {
    return fail((error as Error).message);
  }
  if (control.includes('-')) {
    return fail(`--control takes a stable version, found ${control}.`);
  }
  return {
    entry,
    candidate,
    control: { version: control } satisfies Target,
    script: resolve(script),
    title,
    outDir,
    runs: wholeNumber('--runs', values.runs),
    minutes: wholeNumber('--minutes', values.minutes),
    env: values.env,
    image: values.image,
  };
};

const request = await parseRequest();
const commitOf = (entry: CatalogEntry): string => {
  if (/^[0-9a-f]{40}$/.test(entry.ref)) {
    return entry.ref;
  }
  const url = `https://github.com/${cycleRepo(entry)}`;
  const [sha] = execFileSync('git', ['ls-remote', url, `refs/heads/${entry.ref}`], {
    encoding: 'utf8',
  }).split('\t');
  return sha || fail(`${url} has no branch ${entry.ref}.`);
};

removeAllOnSignal();
try {
  const { entry, candidate, control, script, title, outDir, runs, minutes, env, image } = request;
  mkdirSync(outDir, { recursive: true });
  const commit = commitOf(entry);
  console.log(`Preparing ${entry.repo} at ${commit} on both versions.`);
  const prepared = await prepareProject(
    { entry, commit, env },
    { candidate, control },
    { image, dir: outDir }
  );
  const replayed = await confirmFinding(prepared, { script, runs, minutes, dir: outDir });
  const confirmation =
    replayed.verdict === 'regression'
      ? {
          ...replayed,
          investigation: investigate(resolve(QA_DIR, '..'), candidate, control.version, [
            title,
            ...symptomsOf(replayed),
          ]),
        }
      : replayed;
  const report = [
    `# ${title}`,
    '',
    `Project: ${entry.repo} at ${commit}`,
    '',
    ...confirmationLines(confirmation),
    '',
  ].join('\n');
  writeFileSync(join(outDir, 'confirm.json'), `${JSON.stringify(confirmation, null, 2)}\n`);
  writeFileSync(join(outDir, 'report.md'), report);
  console.log(`\n${report}`);
  if (confirmation.verdict === 'regression') {
    process.exitCode = REGRESSION_EXIT;
  }
} finally {
  removeAll();
}
