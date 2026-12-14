import './lib/installed.ts';

import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { claudeCode, createSandbox } from '@ai-hero/sandcastle';
import { docker } from '@ai-hero/sandcastle/sandboxes/docker';
import { join, resolve } from 'pathe';

import { regularFilesOut, type RefusedCopy } from './lib/copy-out.ts';
import { fail } from './lib/fail.ts';
import { credentialFor, type ProxiedKey } from './lib/key-proxy.ts';
import { forJobLog, liveLine } from './lib/live-log.ts';
import { CHECK_FILE, planFileNames, readHandedOver } from './lib/plan-artifact.ts';
import { checkPlanText } from './lib/plan-check.ts';
import { draftOfPlan } from './lib/plan-draft.ts';
import { planRequest, type PlanRequest } from './lib/plan-request.ts';
import { fence } from './lib/proposals.ts';
import { proxyForSandbox, refuseKeyInSandbox } from './lib/sandbox-key.ts';
import { writeStepSummary } from './lib/step-summary.ts';
import { usageFromStream } from './lib/usage.ts';
import { within } from './lib/wrap-up.ts';

const HELP = `Usage: node ecosystem-qa/write-plan.ts --line <line> [--version <version>] --out <dir> --key-stdin
       node ecosystem-qa/write-plan.ts --check-inputs --line <line> [--version <version>]

Runs Claude Code in the Docker sandbox behind the key proxy, with the /qa-plan skill up to its step 6
for the release line, and writes the plan <line>.md, its window <line>.window.json, draft.json, and
the output of \`qa-plan.ts check\` as check.txt to <out>. Without --version the agent takes the newest
prerelease of the line. Exits 1, and writes nothing to <out>, when the agent wrote no plan that
passes check, or one of another line or version.

The sandbox gets this checkout read-only, an empty output folder, and GH_TOKEN, which must be a token
that can only read. The provider key comes on standard input and never into the environment.

Options:
  --model <id>         Model id (default: claude-opus-5-5)
  --image <name>       Docker image (default: sb-ecosystem-qa)
  --minutes <n>        Minutes after which the agent is stopped (default: 240)
  --check-inputs       Check --line and --version, print them as line= and version= lines, run nothing

Set ECOSYSTEM_QA_FAKE=1 and pass --fake to hand over the fixture plan of 11.0 in place of an agent.`;

const QA_DIR = fileURLToPath(new URL('.', import.meta.url));
const REPO_DIR = resolve(QA_DIR, '..');
const PROMPT_FILE = join(QA_DIR, 'prompts/write-plan.md');
const SANDBOX_REPO = '/home/agent/storybook';
const SANDBOX_OUT = '/home/agent/qa-plan';
const VERIFIER_AGENT = '.claude/agents/plan-verifier.md';
const IDLE_MINUTES = 15;

const { values } = parseArgs({
  options: {
    line: { type: 'string' },
    version: { type: 'string', default: '' },
    out: { type: 'string' },
    model: { type: 'string', default: 'claude-opus-5-5' },
    image: { type: 'string', default: 'sb-ecosystem-qa' },
    minutes: { type: 'string', default: '240' },
    'check-inputs': { type: 'boolean', default: false },
    'key-stdin': { type: 'boolean', default: false },
    fake: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}

const request = planRequest(values.line ?? '', values.version);
if (typeof request === 'string') {
  fail(request);
}
if (values['check-inputs']) {
  console.log(`line=${request.line}\nversion=${request.version ?? ''}`);
  process.exit(0);
}
if (!values.out) {
  fail('Missing --out.', { help: HELP });
}
const outDir = resolve(values.out);
if (existsSync(outDir) && readdirSync(outDir).length > 0) {
  fail(`${outDir} is not empty. Delete it or pass another --out.`);
}
if (values.fake && process.env.ECOSYSTEM_QA_FAKE !== '1') {
  fail('--fake needs ECOSYSTEM_QA_FAKE=1.');
}
const minutes = Number(values.minutes);
if (!Number.isInteger(minutes) || minutes < 1 || minutes > 330) {
  fail(`--minutes ${JSON.stringify(values.minutes)} is not a whole number of minutes up to 330.`);
}

// The real path, because the Docker sandbox bind-mounts the path it is given and macOS's tmpdir()
// is a symlink.
const workDir = mkdtempSync(join(realpathSync(tmpdir()), 'qa-plan-'));
const inbox = join(workDir, 'out');
mkdirSync(inbox);
const names = planFileNames(request.line);

const handOverFixture = () => {
  const plan = readFileSync(join(QA_DIR, 'lib/plan.fixture.md'), 'utf8');
  const parsed = checkPlanText(plan, { catalog: [] }).plan;
  if (!parsed) {
    fail('The fixture plan does not parse.');
  }
  writeFileSync(join(inbox, names.plan), plan);
  writeFileSync(
    join(inbox, names.window),
    readFileSync(join(QA_DIR, 'lib/plan.fixture.window.json'))
  );
  writeFileSync(join(inbox, names.draft), `${JSON.stringify(draftOfPlan(parsed), null, 2)}\n`);
  console.log('write-plan --fake: no agent ran; the fixture plan of 11.0 was handed over.');
};

const runAgent = async ({ line, version }: PlanRequest) => {
  const key = values['key-stdin'] ? readFileSync(0, 'utf8').trim() : undefined;
  const credential = credentialFor(
    { engine: 'claude', os: process.platform === 'linux' ? 'linux' : 'macos', sandbox: 'docker' },
    process.env,
    key
  );
  if (typeof credential === 'string') {
    fail(credential, { help: HELP });
  }
  if (!credential.proxied) {
    fail(
      'A plan is written only behind the key proxy: on Linux, in Docker, with ANTHROPIC_API_KEY passed with --key-stdin.'
    );
  }
  const readToken = process.env.GH_TOKEN;
  if (!readToken) {
    fail('GH_TOKEN is not set. The agent needs a token that can read GitHub.');
  }
  // The scratch repository gives Sandcastle a worktree to mount as the agent's workspace, so that
  // the checkout stays read-only.
  const scratchRepo = join(workDir, 'workspace');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: scratchRepo, stdio: 'ignore' });
  mkdirSync(scratchRepo);
  git('init', '--quiet');
  // Claude Code finds project subagents only in the .claude/agents/ of its working directory.
  if (existsSync(join(REPO_DIR, VERIFIER_AGENT))) {
    cpSync(join(REPO_DIR, VERIFIER_AGENT), join(scratchRepo, VERIFIER_AGENT));
    git('add', VERIFIER_AGENT);
  } else {
    console.warn(
      `${process.env.GITHUB_ACTIONS ? '::warning::' : ''}${VERIFIER_AGENT} is missing, so the agent writes the plan without verifiers.`
    );
  }
  git(
    '-c',
    'user.name=Storybook Ecosystem QA',
    '-c',
    'user.email=ecosystem-qa@storybook.js.org',
    'commit',
    '--quiet',
    '--allow-empty',
    '-m',
    'workspace'
  );

  const logFile = join(workDir, 'run.log');
  const streamFile = join(workDir, 'agent-stream.jsonl');
  const stream = createWriteStream(streamFile);
  const note = (line: string) => console.log(forJobLog(line));
  let refusal: RefusedCopy | undefined;
  let failure: string | undefined;
  let keyProxy: ProxiedKey | undefined;
  let sandbox: Awaited<ReturnType<typeof createSandbox>> | undefined;
  try {
    sandbox = await createSandbox({
      cwd: scratchRepo,
      branch: 'qa-plan',
      sandbox: regularFilesOut(
        docker({
          imageName: values.image,
          // The checkout and the catalog repos are public, and the job token can only read
          // contents, so the token gives the agent nothing that the public pages do not.
          env: { GH_TOKEN: readToken },
          mounts: [
            { hostPath: REPO_DIR, sandboxPath: SANDBOX_REPO, readonly: true },
            { hostPath: inbox, sandboxPath: SANDBOX_OUT },
          ],
        }),
        (refused) => {
          refusal = refused;
        }
      ),
    });
    keyProxy = await proxyForSandbox(credential.value, sandbox.sandboxId ?? '', note);
    const agent = claudeCode(values.model, { effort: 'high', env: keyProxy.agentEnv });
    await refuseKeyInSandbox(keyProxy, sandbox, agent, note);
    await sandbox.run({
      agent,
      name: `qa-plan-${line}`,
      promptFile: PROMPT_FILE,
      promptArgs: {
        LINE: line,
        VERSION_RULE: version
          ? `The plan is for the version ${version}, and its window ends at the tag v${version}.`
          : 'The version is the newest prerelease of the line, as step 1 says.',
        REPO_DIR: SANDBOX_REPO,
        OUT_DIR: SANDBOX_OUT,
      },
      signal: AbortSignal.timeout(minutes * 60_000),
      idleTimeoutSeconds: IDLE_MINUTES * 60,
      logging: {
        type: 'file',
        path: logFile,
        onAgentStreamEvent: (event) => {
          if (event.type === 'raw') {
            stream.write(`${event.line}\n`);
          } else if (event.type === 'text' || event.type === 'toolCall') {
            console.log(liveLine(event));
          }
        },
      },
    });
  } catch (error) {
    failure = `The agent did not finish: ${String(error)}`;
  } finally {
    keyProxy?.close();
    if (sandbox) {
      // A sandbox that may still run can still write to the inbox.
      await within(600, 'Closing the sandbox', sandbox.close()).catch((error: unknown) => {
        failure ??= `The sandbox could not be closed, so nothing it wrote is handed over: ${String(error)}`;
      });
    }
    await new Promise((done) => stream.end(done));
  }
  // What a sandbox hands over after it handed over a link cannot be trusted either.
  if (refusal || failure) {
    fail(forJobLog(refusal?.message ?? failure!));
  }
  const usage = usageFromStream(streamFile, 'claude', values.model);
  note(
    `The agent used ${usage.inputTokens} input, ${usage.outputTokens} output, ${usage.cacheReadTokens ?? 0} cache-read and ${usage.cacheWriteTokens ?? 0} cache-write tokens, ${usage.usd === null ? 'unpriced' : `$${usage.usd.toFixed(2)}`}.`
  );
};

const summarize = (text: string) =>
  writeStepSummary(`### QA plan for Storybook ${request.line}\n\n${fence(text, 'text')}\n`);

if (values.fake) {
  handOverFixture();
} else {
  await runAgent(request);
}

// From here on only the host's own copies are read, never a file the sandbox can still reach.
const checked = join(workDir, 'checked');
mkdirSync(checked);
for (const name of Object.values(names)) {
  const read = readHandedOver(join(inbox, name), 'the output folder');
  if ('refusal' in read) {
    summarize(read.refusal);
    fail(read.refusal);
  }
  writeFileSync(join(checked, name), read.bytes);
}

const check = spawnSync(
  process.execPath,
  [
    join(QA_DIR, 'qa-plan.ts'),
    'check',
    join(checked, names.plan),
    '--window',
    join(checked, names.window),
  ],
  { encoding: 'utf8' }
);
const plan = checkPlanText(readFileSync(join(checked, names.plan), 'utf8'), { catalog: [] }).plan;
const mismatch =
  plan && plan.line !== request.line
    ? `The plan is for the line ${plan.line}, not for ${request.line}.`
    : plan && request.version && plan.version !== request.version
      ? `The plan is for the version ${plan.version}, not for ${request.version}.`
      : undefined;
const checkOutput = forJobLog(`${check.stdout}${check.stderr}`.trim());
summarize([checkOutput, ...(mismatch ? [mismatch] : [])].join('\n'));
if (check.status !== 0 || mismatch) {
  console.error(checkOutput);
  fail(mismatch ?? `The plan does not pass check, so ${outDir} holds nothing to open a PR from.`);
}
mkdirSync(outDir, { recursive: true });
for (const name of Object.values(names)) {
  writeFileSync(join(outDir, name), readFileSync(join(checked, name)));
}
writeFileSync(join(outDir, CHECK_FILE), `${checkOutput}\n`);
console.log(checkOutput);
console.log(
  `Wrote the plan of ${request.line}, its window, the draft and ${CHECK_FILE} to ${outDir}.`
);
