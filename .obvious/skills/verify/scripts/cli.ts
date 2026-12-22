import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { expect } from '@playwright/test';

import { ensureBuild } from './build.ts';
import { type Step, readSteps, record, writeReport } from './evidence.ts';
import { candidates, connect, hasTarget, locate, snapshot, toUrl, waitForPreview } from './page.ts';
import {
  currentRun,
  doctor,
  evidenceDir,
  isolatedEnv,
  launch,
  requireHealthy,
  requireRun,
  runDir,
  saveRun,
  teardown,
} from './run.ts';
import { CODE_DIR, ROOT, Refusal } from './shared.ts';

const TARGET_HELP = `
Target (one of):
  --role <role> --name <name>   ARIA role and accessible name. --name matches a substring unless --exact
  --row <entry-id>              Sidebar row by index entry id. Scrolls the virtualized tree to it
  --label, --text, --testid     Form label, visible text, data-testid
  --selector <selector>         Playwright selector. The last resort
Narrow it:
  --in preview                  Look in the story canvas. The default is the manager UI
  --within <selector>           Look inside this element, e.g. 'role=tabpanel[name="Controls"]'
  --text <text>                 With --role or --selector: only elements that contain the text
  --exact, --nth <index>`;

const HELP: Record<string, string> = {
  launch: `launch [--port <n>] [--viewport 1440x900]
  Compile, start an isolated Storybook on a free port, open it in a headless browser.
  Refuses when this checkout already has a verify run.`,
  restart: `restart [--reason <why>]
  Compile and start again after a code change. Starts a new attempt in the same evidence folder.`,
  doctor: `doctor [--url <url>]
  Read-only. Is the instance ours, alive, and built from the current sources?
  Every driving command runs this first and refuses when it fails.`,
  open: `open <path>
  Load a page as a visitor with a link does: /story/<id>, /docs/<id>, /settings/shortcuts, or ?path=...&args=...`,
  reload: `reload
  Reload the page, to check that a state survives.`,
  click: `click <target>`,
  hover: `hover <target>`,
  fill: `fill <target> --value <text>
  Replace the content of a field.`,
  select: `select <target> --value <option>
  Choose an option of a native select by its label or value.`,
  press: `press <keys> [<target>]
  Press a shortcut, e.g. "Alt+S" or "ControlOrMeta+K". With a target, focus that element first.`,
  look: `look [--in preview] [--within <selector>]
  Print the accessibility tree, to find targets. Records nothing.`,
  expect: `expect [--not] [--timeout <ms>] <condition>
  Wait up to 10 s for an observable state. A miss is recorded and fails the attempt.
Conditions on a target (visible is the default):
  --count <n>   --contains <text>   --has-value <text>   --attr <name=value>   --checked   --focused
Other conditions:
  --url-contains <text>
  --file <path> --contains <text>        A file, relative to the repository root
  --output-contains <text>               Output of the last tools command
  --exit-code <n>                        Exit code of the last tools command
  --js <expression> [--in preview]       Read state the UI does not show. Never use it to act`,
  tools: `tools <args...>
  Run "storybook tools <args>" against this instance. Adds --port unless you pass --port, --attach or --no-attach.
  Any exit code is recorded as a completed action. Check it with expect --exit-code.`,
  skip: `skip --what <behaviour> --why <reason>
  Record something you could not verify. The verdict becomes "incomplete".`,
  attempt: `attempt --reason <why>
  Start a clean attempt on the same instance, as a first visit: after exploring or after a wrong check. Earlier attempts stay in the report.`,
  report: `report
  Judge the current attempt and write report.md. pass exits 0, fail 1, incomplete 3.`,
  recipe: `recipe <feature>
  Run every command in features/<feature>.md in order, as a new attempt, and judge it.
  Shows whether the map and the feature still agree. It does not prove your change: drive that yourself.`,
  cleanup: `cleanup
  Stop the processes this run started, by pid, and remove its scratch state. Evidence stays.`,
};

const USAGE = `Drive the internal Storybook UI and keep proof of it.

  node .agents/skills/verify/scripts/verify.ts <command> [options]

Lifecycle   launch  restart  doctor  cleanup
Drive       open  reload  click  hover  fill  select  press  tools
Check       look  expect
Prove       skip  attempt  report
Map         recipe

<command> --help shows the options. Every command prints one JSON object, except look.
Exit codes: 0 ok, 1 failed step or verdict, 2 refused (the "next" field says what to do), 3 incomplete.`;

const options = {
  help: { type: 'boolean', short: 'h' },
  port: { type: 'string' },
  viewport: { type: 'string', default: '1440x900' },
  url: { type: 'string' },
  reason: { type: 'string' },
  what: { type: 'string' },
  why: { type: 'string' },
  in: { type: 'string' },
  within: { type: 'string' },
  role: { type: 'string' },
  name: { type: 'string' },
  text: { type: 'string' },
  label: { type: 'string' },
  testid: { type: 'string' },
  selector: { type: 'string' },
  row: { type: 'string' },
  exact: { type: 'boolean' },
  nth: { type: 'string' },
  value: { type: 'string' },
  not: { type: 'boolean' },
  timeout: { type: 'string', default: '10000' },
  count: { type: 'string' },
  contains: { type: 'string' },
  'has-value': { type: 'string' },
  attr: { type: 'string' },
  checked: { type: 'boolean' },
  focused: { type: 'boolean' },
  'url-contains': { type: 'string' },
  file: { type: 'string' },
  'output-contains': { type: 'string' },
  'exit-code': { type: 'string' },
  js: { type: 'string' },
} as const;

const parse = (args: string[]) => parseArgs({ args, options, allowPositionals: true });
type Values = ReturnType<typeof parse>['values'];

const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
const log = (message: string) => console.error(`verify: ${message}`);
const quote = (argument: string) =>
  /^[\w./:@=+-]+$/.test(argument) ? argument : `'${argument.replaceAll("'", `'\\''`)}'`;
const plain = (error: unknown) =>
  (error instanceof Error ? error.message : `${error}`).replace(/\u001b\[[0-9;]*m/g, '').trim();

const need = (value: string | undefined, flag: string, command: string) => {
  if (!value) {
    throw new Refusal(`${command} needs ${flag}.`, `Usage: ${HELP[command]}`);
  }
  return value;
};

const summary = (run: Parameters<typeof evidenceDir>[0], step: Step, extra: object = {}) => ({
  ok: step.ok,
  step: step.n,
  ...extra,
  ...(step.detail ? { detail: step.detail } : {}),
  ...(step.url ? { url: step.url } : {}),
  ...(step.consoleErrors?.length ? { consoleErrors: step.consoleErrors } : {}),
  evidence: (step.files ?? []).map((file) => relative(ROOT, join(evidenceDir(run), file))),
});

async function act(
  command: string,
  argv: string[],
  values: Values,
  positional: string | undefined
) {
  const run = await requireHealthy();
  const { page, errors, disconnect } = await connect(run.browserPort);
  try {
    let detail: string | undefined;
    let ok = true;
    let preview: string | undefined;
    try {
      if (command === 'open') {
        await page.goto(toUrl(run.url, need(positional, 'a path', command)));
        preview = await waitForPreview(page);
      } else if (command === 'reload') {
        await page.reload();
        preview = await waitForPreview(page);
      } else if (command === 'press') {
        const keys = need(positional, 'keys', command);
        await (hasTarget(values)
          ? (await locate(page, values)).press(keys)
          : page.keyboard.press(keys));
      } else {
        const target = await locate(page, values);
        if (command === 'click') {
          await target.click();
        } else if (command === 'hover') {
          await target.hover();
        } else {
          const value = values.value ?? need(undefined, '--value', command);
          await (command === 'fill' ? target.fill(value) : target.selectOption(value));
        }
      }
    } catch (error) {
      if (error instanceof Refusal) {
        throw error;
      }
      ok = false;
      detail = plain(error);
    }
    const step = await record(
      run,
      {
        kind: 'action',
        command: [command, ...argv.map(quote)].join(' '),
        ok,
        detail,
        consoleErrors: errors,
      },
      { page, preview: values.in === 'preview' }
    );
    const found = /locator resolved to/.test(detail ?? '');
    print(
      summary(run, step, {
        ...(preview ? { preview } : {}),
        ...(ok
          ? {}
          : {
              ...(!hasTarget(values) || found ? {} : await candidates(page, values)),
              next: found
                ? `The target exists, but: ${detail!.match(/- (.*(?:intercepts pointer events|is not \w+|outside of the viewport).*)/)?.[1] ?? 'it did not accept the action'}. Look at the screenshot: an open dialog or search can cover it. If a user would be stuck here too, it is a finding`
                : 'Fix the target, then start a clean attempt with: attempt --reason "..."',
            }),
      })
    );
    return ok ? 0 : 1;
  } finally {
    await disconnect();
  }
}

/** Start as a first visit: no remembered layout, selection or search. */
async function openHome(run: ReturnType<typeof requireRun>) {
  const { page, disconnect } = await connect(run.browserPort);
  try {
    if (page.url().startsWith(run.url)) {
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
    }
    await page.goto(run.url);
    await page.getByRole('treegrid', { name: 'Stories' }).waitFor({ timeout: 60_000 });
    await waitForPreview(page);
  } finally {
    await disconnect();
  }
}

const lastToolsStep = (steps: Step[]) => {
  const step = steps.findLast(({ command }) => command.startsWith('tools'));
  if (!step) {
    throw new Refusal('No tools command has run in this attempt.', 'Run: tools <args...>');
  }
  return step;
};

async function check(argv: string[], values: Values) {
  const run = await requireHealthy();
  const timeout = Number(values.timeout);
  const negate = values.not ?? false;
  const { page, errors, disconnect } = await connect(run.browserPort);
  const polled = (read: () => unknown) => {
    const assertion = expect.poll(read, { timeout });
    return negate ? assertion.not : assertion;
  };
  try {
    let ok = true;
    let detail: string | undefined;
    try {
      if (values['url-contains'] !== undefined) {
        await polled(() => decodeURIComponent(page.url())).toContain(values['url-contains']);
      } else if (values.file) {
        const path = resolve(ROOT, values.file);
        const text = need(values.contains, '--contains', 'expect');
        await polled(() => (existsSync(path) ? readFileSync(path, 'utf8') : '')).toContain(text);
      } else if (values['output-contains'] !== undefined || values['exit-code'] !== undefined) {
        const dir = evidenceDir(run);
        const [output] = lastToolsStep(readSteps(dir)).files!;
        const recorded = JSON.parse(readFileSync(join(dir, output), 'utf8')) as {
          exitCode: number;
          stdout: string;
          stderr: string;
        };
        const outcome =
          values['exit-code'] !== undefined
            ? expect(recorded.exitCode)
            : expect(`${recorded.stdout}${recorded.stderr}`);
        const assertion = negate ? outcome.not : outcome;
        if (values['exit-code'] !== undefined) {
          assertion.toBe(Number(values['exit-code']));
        } else {
          assertion.toContain(values['output-contains']);
        }
      } else if (values.js) {
        const expression = values.js;
        const read = () =>
          values.in === 'preview'
            ? page
                .frameLocator('#storybook-preview-iframe')
                .locator('html')
                .evaluate((_, source) => Boolean((0, eval)(source)), expression)
            : page.evaluate((source) => Boolean((0, eval)(source)), expression);
        await polled(read).toBe(true);
      } else {
        const target = await locate(page, values);
        const assertion = negate ? expect(target).not : expect(target);
        if (values.count !== undefined) {
          await assertion.toHaveCount(Number(values.count), { timeout });
        } else if (values.contains !== undefined) {
          await assertion.toContainText(values.contains, { timeout });
        } else if (values['has-value'] !== undefined) {
          await assertion.toHaveValue(values['has-value'], { timeout });
        } else if (values.attr) {
          const [name, ...rest] = values.attr.split('=');
          await assertion.toHaveAttribute(name, rest.join('='), { timeout });
        } else if (values.checked) {
          await assertion.toBeChecked({ timeout });
        } else if (values.focused) {
          await assertion.toBeFocused({ timeout });
        } else {
          await assertion.toBeVisible({ timeout });
        }
      }
    } catch (error) {
      if (error instanceof Refusal) {
        throw error;
      }
      ok = false;
      detail = plain(error);
    }
    if (hasTarget(values)) {
      const target = await locate(page, values);
      await target
        .first()
        .scrollIntoViewIfNeeded({ timeout: 500 })
        .catch(() => {});
    }
    const step = await record(
      run,
      {
        kind: 'check',
        command: ['expect', ...argv.map(quote)].join(' '),
        ok,
        negative: negate || values.count === '0' || undefined,
        detail,
        consoleErrors: errors,
      },
      { page, preview: values.in === 'preview' }
    );
    print(
      summary(
        run,
        step,
        ok
          ? {}
          : {
              ...(hasTarget(values) && /not found/.test(detail ?? '')
                ? await candidates(page, values)
                : {}),
              next: 'If the behaviour is wrong, the check did its job: fix the code and run restart, or report the bug. Only if the check itself was wrong: attempt --reason "..."',
            }
      )
    );
    return ok ? 0 : 1;
  } finally {
    await disconnect();
  }
}

async function tools(args: string[]) {
  const run = await requireHealthy();
  const targeted = args.some((argument) => /^(--port|-p|--attach|--no-attach)(=|$)/.test(argument));
  const full = ['tools', ...(targeted ? [] : ['--port', `${run.port}`]), ...args];
  const result = spawnSync(process.execPath, ['core/dist/bin/dispatcher.js', ...full], {
    cwd: CODE_DIR,
    env: isolatedEnv(run),
    encoding: 'utf8',
    timeout: 300_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = {
    command: `storybook ${full.map(quote).join(' ')}`,
    exitCode: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
  const ok = result.status !== null;
  const step = await record(
    run,
    {
      kind: 'action',
      command: full.map(quote).join(' '),
      ok,
      detail: ok ? undefined : 'did not exit within 300 s',
    },
    { text: { '.output.json': `${JSON.stringify(output, null, 2)}\n` } }
  );
  print(summary(run, step, output));
  return ok ? 0 : 1;
}

const SKILL_DIR = join(import.meta.dirname, '..');
const RECIPE_COMMAND = /`((?:verify|git checkout --|perl -pi) [^`]+)`/g;

async function recipe(feature: string) {
  const file = join(SKILL_DIR, 'features', `${feature}.md`);
  if (!existsSync(file)) {
    throw new Refusal(
      `There is no ${relative(ROOT, file)}.`,
      'See features/README.md for the names.'
    );
  }
  const section =
    readFileSync(file, 'utf8')
      .split(/^## /m)
      .find((part) => part.startsWith('Driving it')) ?? '';
  const commands = [...section.matchAll(RECIPE_COMMAND)].map(([, command]) => command);
  const edited = [
    ...new Set(
      commands.flatMap(
        (command) => command.match(/(?<=^(?:git checkout --|perl -pi .*) )code\/\S+$/) ?? []
      )
    ),
  ];
  const dirty = edited.filter(
    (path) => spawnSync('git', ['diff', '--quiet', 'HEAD', '--', path], { cwd: ROOT }).status !== 0
  );
  if (dirty.length > 0) {
    throw new Refusal(
      `The recipe writes to and restores ${dirty.join(', ')}, which has uncommitted changes.`,
      'Commit them first.'
    );
  }

  await main(['attempt', '--reason', `recipe ${feature}`]);
  const environment = { ...process.env, VERIFY: join(import.meta.dirname, 'verify.ts') };
  try {
    for (const command of commands) {
      const { status } = spawnSync(
        'sh',
        ['-c', `verify() { "${process.execPath}" "$VERIFY" "$@"; }; ${command}`],
        { cwd: ROOT, env: environment, encoding: 'utf8' }
      );
      console.error(`${status === 0 ? 'ok    ' : 'FAILED'} ${command}`);
    }
  } finally {
    if (edited.length > 0) {
      spawnSync('git', ['checkout', '--', ...edited], { cwd: ROOT });
    }
  }
  return main(['report']);
}

async function main([command, ...argv]: string[]): Promise<number> {
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(USAGE);
    return 0;
  }
  if (!HELP[command]) {
    throw new Refusal(
      `Unknown command: ${command}.`,
      `Use one of: ${Object.keys(HELP).join(', ')}.`
    );
  }
  if (command === 'tools' && argv[0] !== '--help') {
    return tools(argv);
  }
  const { values, positionals } = parse(argv);
  if (values.help) {
    console.log(
      `${HELP[command]}${/<target>|on a target/.test(HELP[command]) ? `\n${TARGET_HELP}` : ''}`
    );
    return 0;
  }

  switch (command) {
    case 'launch':
    case 'restart': {
      const previous = command === 'restart' ? currentRun() : undefined;
      if (command === 'restart') {
        if (!previous) {
          requireRun();
        }
        ensureBuild(log);
        await teardown(previous!);
      }
      const run = await launch(
        {
          port: values.port ? Number(values.port) : undefined,
          viewport: values.viewport,
          id: previous?.id,
          attempt: previous && previous.attempt + 1,
        },
        log
      );
      if (previous) {
        writeFileSync(
          join(evidenceDir(run), 'reason.txt'),
          values.reason ?? 'restarted after a code change'
        );
      }
      await openHome(run);
      print({
        ok: true,
        url: run.url,
        serverPid: run.server!.pid,
        browserPid: run.browser!.pid,
        evidence: relative(ROOT, evidenceDir(run)),
      });
      return 0;
    }
    case 'doctor': {
      const checks = await doctor(values.url);
      const ok = checks.every((entry) => entry.ok);
      print({ ok, checks });
      return ok ? 0 : 2;
    }
    case 'look': {
      const run = await requireHealthy();
      const { page, disconnect } = await connect(run.browserPort);
      try {
        console.log(await snapshot(page, values));
      } finally {
        await disconnect();
      }
      return 0;
    }
    case 'expect':
      return check(argv, values);
    case 'recipe':
      return recipe(need(positionals[0], 'a feature name', command));
    case 'skip': {
      const run = requireRun();
      const detail = `${need(values.what, '--what', command)}: ${need(values.why, '--why', command)}`;
      print(summary(run, await record(run, { kind: 'skip', command, ok: false, detail })));
      return 0;
    }
    case 'attempt': {
      const reason = need(values.reason, '--reason', command);
      const run = await requireHealthy();
      run.attempt += 1;
      mkdirSync(evidenceDir(run), { recursive: true });
      writeFileSync(join(evidenceDir(run), 'reason.txt'), reason);
      saveRun(run);
      await openHome(run);
      print({ ok: true, attempt: run.attempt, evidence: relative(ROOT, evidenceDir(run)) });
      return 0;
    }
    case 'report': {
      const result = writeReport(requireRun(), await doctor());
      print({ ...result, report: relative(ROOT, result.report) });
      return { pass: 0, fail: 1, incomplete: 3 }[result.verdict];
    }
    case 'cleanup': {
      const run = currentRun();
      if (!run) {
        print({ ok: true, stopped: [], detail: 'nothing to clean up' });
        return 0;
      }
      const result = await teardown(run);
      print({ ok: true, ...result, evidence: relative(ROOT, runDir(run)) });
      return 0;
    }
    default:
      return act(command, argv, values, positionals[0]);
  }
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (error instanceof Refusal) {
    print({ ok: false, refused: error.message, next: error.next });
  } else if ((error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) {
    print({ ok: false, refused: plain(error), next: 'See --help.' });
  } else {
    print({
      ok: false,
      crashed: error instanceof Error ? error.stack : `${error}`,
      next: 'Run doctor. If it is ok, run the command again. If it crashes again, this is a bug in the driver.',
    });
  }
  process.exitCode = 2;
}
