import './lib/installed.ts';

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { join, resolve } from 'pathe';
import { z } from 'zod';

import { loadEntries } from './lib/catalog.ts';
import { readConfirmations } from './lib/confirm.ts';
import { groupByProject, renderConfirmations, type Replayable } from './lib/confirm-sweep.ts';
import { fail } from './lib/fail.ts';
import { readPlanScope } from './lib/plan-scope.ts';
import { confirmFinding, prepareProject, removeAll, removeAllOnSignal } from './lib/replay.ts';
import { Proposal, type Confirmations } from './lib/schema.ts';
import { writeStepSummary } from './lib/step-summary.ts';
import { collectedTarget, stableBefore } from './lib/target.ts';

const HELP = `Usage: node ecosystem-qa/confirm-findings.ts --proposals <proposals.json> --version <version> [--build <full SHA>] --out <dir> [--plan <file> --batch <n>] [options]

Replays the finding of each issue proposal that has a replay script and no confirmation yet, on the
version under test and on the newest stable version below it, as confirm.ts does for one finding.
Findings of one project share its two upgraded states. No agent runs, and nothing needs a token.

Writes <out>/confirmations.json after every finding, for file.ts --confirmations and collect.ts
--confirmations, the logs next to it, and a table to $GITHUB_STEP_SUMMARY (stdout when unset).
A proposal that is not replayed is named there with the reason, and is filed without a verdict.

Options:
  --runs <n>       Replays on each version (default: 3)
  --minutes <n>    Start no other finding after this time (default: 90)
  --image <name>   Docker image (default: sb-ecosystem-qa)`;

const REPLAY_MINUTES = 5;

const { values } = parseArgs({
  options: {
    proposals: { type: 'string' },
    version: { type: 'string' },
    build: { type: 'string' },
    out: { type: 'string' },
    plan: { type: 'string' },
    batch: { type: 'string' },
    runs: { type: 'string', default: '3' },
    minutes: { type: 'string', default: '90' },
    image: { type: 'string', default: 'sb-ecosystem-qa' },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
const [runs, minutes] = [Number(values.runs), Number(values.minutes)];
if (!values.proposals || !values.version || !values.out || !(runs > 0) || !(minutes > 0)) {
  fail('Pass --proposals, --version and --out, and --runs and --minutes above 0.', { help: HELP });
}

const candidate = collectedTarget(values.version!, values.build);
const control = { version: await stableBefore(candidate.version) };
const entries = loadEntries(readPlanScope(values)?.plan);
const proposals = z.array(Proposal).parse(JSON.parse(readFileSync(values.proposals!, 'utf8')));
const outDir = resolve(values.out!);
const deadline = Date.now() + minutes * 60_000;

mkdirSync(outDir, { recursive: true });
const file = join(outDir, 'confirmations.json');
const confirmations: Confirmations = readConfirmations(file, candidate);
const save = () => writeFileSync(file, `${JSON.stringify(confirmations, null, 2)}\n`);
save();

const { projects, left } = groupByProject(proposals, entries);
const outOfTime = (proposal: Replayable) =>
  left.push({ title: proposal.title, reason: `the ${minutes} minutes were used up` });

removeAllOnSignal();
try {
  for (const { project, findings } of projects) {
    if (Date.now() > deadline) {
      findings.forEach(outOfTime);
      continue;
    }
    const dir = join(outDir, 'logs', `${project.entry.id}-${findings[0]!.fingerprint}`);
    console.log(`Preparing ${project.entry.repo} at ${project.commit} on both versions.`);
    const prepared = await prepareProject(
      project,
      { candidate, control },
      { image: values.image, dir }
    );
    for (const finding of findings) {
      if (Date.now() > deadline) {
        outOfTime(finding);
        continue;
      }
      console.log(`Replaying ${finding.fingerprint} ${finding.title}`);
      confirmations[finding.fingerprint] = await confirmFinding(prepared, {
        script: resolve(finding.replay.script),
        runs,
        minutes: REPLAY_MINUTES,
        dir: join(dir, finding.fingerprint),
      });
      save();
    }
    removeAll();
  }
} finally {
  removeAll();
  writeStepSummary(renderConfirmations(proposals, confirmations, left));
}
for (const { fingerprint, title } of proposals) {
  if (process.env.GITHUB_ACTIONS && confirmations[fingerprint]?.verdict === 'regression') {
    console.log(
      `::error title=Regression::${title.replaceAll(/\s+/g, ' ').replaceAll('%', '%25')}`
    );
  }
}
