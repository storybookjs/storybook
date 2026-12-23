import './lib/installed.ts';

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import { symptomsOf } from './lib/confirm.ts';
import { fail } from './lib/fail.ts';
import { investigate } from './lib/investigate.ts';
import { Confirmations, Proposal } from './lib/schema.ts';

const HELP = `Usage: node ecosystem-qa/leads.ts --proposals <proposals.json> --confirmations <confirmations.json>

Adds to each regression in --confirmations the PRs that only the version under test has and the
issues of storybookjs/storybook that share words with the finding, read with git and gh.
In a shallow checkout it first fetches the history of both versions, without file contents.`;

const MONOREPO_DIR = fileURLToPath(new URL('..', import.meta.url));

const { values } = parseArgs({
  options: {
    proposals: { type: 'string' },
    confirmations: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (!values.proposals || !values.confirmations) {
  fail('Pass --proposals and --confirmations.', { help: HELP });
}

const proposals = z.array(Proposal).parse(JSON.parse(readFileSync(values.proposals!, 'utf8')));
const confirmations = Confirmations.parse(JSON.parse(readFileSync(values.confirmations!, 'utf8')));
const regressions = proposals.flatMap(({ fingerprint, title }) => {
  const confirmation = confirmations[fingerprint];
  return confirmation?.verdict === 'regression' && !confirmation.investigation
    ? [{ fingerprint, title, confirmation }]
    : [];
});

const git = (...args: string[]) =>
  execFileSync('git', args, {
    cwd: MONOREPO_DIR,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();

const [first] = regressions;
if (first && git('rev-parse', '--is-shallow-repository') === 'true') {
  const { candidate, control } = first.confirmation;
  const tag = (version: string) => `+refs/tags/v${version}:refs/tags/v${version}`;
  git(
    ...['fetch', '--quiet', '--no-tags', '--unshallow', '--filter=blob:none', 'origin'],
    tag(control.version),
    candidate.build ?? tag(candidate.version)
  );
}
for (const { fingerprint, title, confirmation } of regressions) {
  confirmations[fingerprint] = {
    ...confirmation,
    investigation: investigate(MONOREPO_DIR, confirmation.candidate, confirmation.control.version, [
      title,
      ...symptomsOf(confirmation),
    ]),
  };
}
writeFileSync(values.confirmations!, `${JSON.stringify(confirmations, null, 2)}\n`);
console.log(`Looked for leads on ${regressions.length} regressions.`);
