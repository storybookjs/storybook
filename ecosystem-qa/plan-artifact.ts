import './lib/installed.ts';

import { parseArgs } from 'node:util';

import { fail } from './lib/fail.ts';
import { readArtifact } from './lib/plan-artifact.ts';
import { planRequest } from './lib/plan-request.ts';

const HELP = `Usage: node ecosystem-qa/plan-artifact.ts --line <line> [--version <version>] [--from <version>] <dir>

Checks the artifact of a plan run in <dir> before anything of it is used: it holds exactly
<name>.md, <name>.window.json, draft.json and check.txt, each a regular file of at most 4 MiB that
holds nothing with the shape of a credential. The name is the one write-plan.ts gives the plan of
the same --line, --version and --from: the line, or the version of a patch. Exits 1 with the reason
otherwise.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    line: { type: 'string' },
    version: { type: 'string' },
    from: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
const [dir, ...rest] = positionals;
if (!values.line || !dir || rest.length > 0) {
  fail('Pass --line and one folder.', { help: HELP });
}
const request = planRequest({ line: values.line, version: values.version, from: values.from });
if (typeof request === 'string') {
  fail(request);
}
const read = readArtifact(dir, request.name);
if ('refusal' in read) {
  fail(read.refusal);
}
console.log(`The artifact in ${dir} holds the plan files of ${request.name} and nothing else.`);
