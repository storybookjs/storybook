import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import type { Page } from '@playwright/test';

import { type Check, type Run, evidenceDir, runDir } from './run.ts';
import { ROOT } from './shared.ts';
import { snapshot } from './page.ts';

export type Step = {
  n: number;
  at: string;
  kind: 'action' | 'check' | 'skip';
  command: string;
  ok: boolean;
  /** Set on a check that asserts absence, which a mistyped target also satisfies. */
  negative?: boolean;
  detail?: string;
  url?: string;
  files?: string[];
  consoleErrors?: string[];
};

const stepsFile = (dir: string) => join(dir, 'steps.jsonl');

export const readSteps = (dir: string): Step[] =>
  existsSync(stepsFile(dir))
    ? readFileSync(stepsFile(dir), 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

export async function record(
  run: Run,
  step: Omit<Step, 'n' | 'at'>,
  capture: { page?: Page; preview?: boolean; text?: Record<string, string> } = {}
): Promise<Step> {
  const dir = evidenceDir(run);
  mkdirSync(dir, { recursive: true });
  const n = readSteps(dir).length + 1;
  const prefix = `${String(n).padStart(3, '0')}-${step.command.split(' ')[0]}`;
  const files: string[] = [];
  const save = (suffix: string, content: string | Buffer) => {
    writeFileSync(join(dir, `${prefix}${suffix}`), content);
    files.push(`${prefix}${suffix}`);
  };
  if (capture.page) {
    save('.png', await capture.page.screenshot());
    save(
      '.aria.yml',
      await snapshot(capture.page, { in: capture.preview ? 'preview' : 'manager' }).catch(
        (error) => `${error}`
      )
    );
  }
  for (const [suffix, text] of Object.entries(capture.text ?? {})) {
    save(suffix, text);
  }
  const full: Step = { n, at: new Date().toISOString(), ...step, url: capture.page?.url(), files };
  appendFileSync(stepsFile(dir), `${JSON.stringify(full)}\n`);
  return full;
}

/**
 * `pass` needs a healthy instance, no failed step, and a positive check after the last action.
 * Anything left unchecked makes the best possible verdict `incomplete`.
 */
export function judge(steps: Step[], checks: Check[]) {
  const failed = steps.filter(({ ok, kind }) => !ok && kind !== 'skip');
  const skipped = steps.filter(({ kind }) => kind === 'skip');
  const lastAction = steps.findLastIndex(({ kind }) => kind === 'action');
  const proven = steps
    .slice(lastAction + 1)
    .some(({ kind, ok, negative }) => kind === 'check' && ok && !negative);
  const reasons = [
    ...failed.map(
      ({ n, command, detail }) =>
        `step ${n} failed: ${command}${detail ? ` (${detail.split('\n')[0]})` : ''}`
    ),
    ...checks.filter(({ ok }) => !ok).map(({ detail }) => `doctor: ${detail}`),
  ];
  if (reasons.length > 0) {
    return { verdict: 'fail' as const, reasons };
  }
  if (lastAction === -1) {
    reasons.push('no user action was driven');
  } else if (!proven) {
    reasons.push('no check that something is present follows the last action');
  }
  reasons.push(...skipped.map(({ detail }) => `not verified: ${detail}`));
  return { verdict: reasons.length > 0 ? ('incomplete' as const) : ('pass' as const), reasons };
}

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

export function writeReport(run: Run, checks: Check[]) {
  const dir = runDir(run);
  const attempts = readdirSync(dir)
    .filter((name) => /^attempt-\d+$/.test(name))
    .sort((a, b) => Number(a.slice(8)) - Number(b.slice(8)));
  const current = `attempt-${run.attempt}`;
  const { verdict, reasons } = judge(readSteps(join(dir, current)), checks);
  const uncommitted = git('status', '--short').trim();
  writeFileSync(join(dir, 'uncommitted.patch'), git('diff', 'HEAD', '--binary'));

  const lines = [
    `# Verification: ${verdict.toUpperCase()}`,
    '',
    ...reasons.map((reason) => `- ${reason}`),
    ...(reasons.length > 0 ? [''] : []),
    `Commit \`${run.head}\`${uncommitted ? ' plus uncommitted changes (`uncommitted.patch`):' : ', no uncommitted changes.'}`,
    ...(uncommitted ? ['', '```', uncommitted, '```'] : []),
    '',
    '## Doctor',
    '',
    ...checks.map(({ check, ok, detail }) => `- ${ok ? 'ok' : 'FAILED'} ${check}: ${detail}`),
  ];
  for (const name of attempts) {
    const reasonFile = join(dir, name, 'reason.txt');
    lines.push('', `## ${name}${name === current ? ' (this verdict)' : ' (superseded)'}`, '');
    if (existsSync(reasonFile)) {
      lines.push(`Started because: ${readFileSync(reasonFile, 'utf8')}`, '');
    }
    lines.push('| # | Kind | Result | Command | Evidence |', '| --- | --- | --- | --- | --- |');
    for (const step of readSteps(join(dir, name))) {
      const cells = [
        `${step.n}`,
        step.kind,
        step.kind === 'skip'
          ? 'NOT VERIFIED'
          : step.ok
            ? 'ok'
            : `**FAILED** ${step.detail?.split('\n')[0] ?? ''}`,
        `\`${step.command}\``,
        (step.files ?? [])
          .map((file) => `[${file.split('.').slice(1).join('.')}](${name}/${file})`)
          .join(' '),
      ];
      lines.push(
        `| ${cells.map((cell) => cell.replaceAll('|', '\\|').replaceAll('\n', ' ')).join(' | ')} |`
      );
    }
  }
  const path = join(dir, 'report.md');
  writeFileSync(path, `${lines.join('\n')}\n`);
  return { verdict, reasons, report: path };
}
