import { parseArgs } from 'node:util';

import { fail } from './lib/fail.ts';
import { resolveBuild } from './lib/target.ts';

const HELP = `Usage: node ecosystem-qa/build.ts <build>

Resolves a build that pkg.pr.new holds of storybookjs/storybook, as the canary comment of a pull
request names it: its commit SHA, short or full, or its address such as
https://pkg.pr.new/storybook@f9e865b. Prints build=<full SHA> and version=<the version it installs>,
the outputs that a sweep passes to its runs, or exits 1 with the reason. A short SHA is resolved
through the GitHub API, with GH_TOKEN when it is set.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { help: { type: 'boolean', default: false } },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
const [given, ...rest] = positionals;
if (given === undefined || rest.length > 0) {
  fail(`Pass one build.\n\n${HELP}`, { annotate: false });
}
const found = await resolveBuild(given);
if ('refusal' in found) {
  fail(found.refusal);
}
console.log(`build=${found.commit}\nversion=${found.version}`);
