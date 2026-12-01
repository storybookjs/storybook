// TEMPORARY: finds out what keeps a fresh project directory busy on the Windows CI runner. Each
// test fails on purpose with what it saw, so the result shows in the CI test report.
import { describe, expect, it } from 'vitest';

import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

import { join } from 'pathe';

const DIST = join(import.meta.dirname, '../../dist');
const BUILT = existsSync(join(DIST, 'telemetry/index.js'));

function makeProject({ git = true } = {}) {
  const project = mkdtempSync(join(tmpdir(), 'sb-diag-'));
  mkdirSync(join(project, '.storybook'));
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({ type: 'module', devDependencies: { storybook: '^10.1.0' } })
  );
  writeFileSync(
    join(project, '.storybook/main.js'),
    "export default { stories: [], framework: '@storybook/react-vite' };"
  );
  writeFileSync(join(project, '.storybook/preview.js'), 'export default { globalTypes: {} };');
  if (git) {
    execFileSync('git', ['init', '--quiet'], { cwd: project });
    execFileSync('git', ['remote', 'add', 'origin', 'https://example.com/a/b.git'], {
      cwd: project,
    });
  }
  return project;
}

async function plainDelete(project: string) {
  const start = Date.now();
  try {
    rmSync(project, { recursive: true });
    return `plain delete ok`;
  } catch (error: any) {
    const failedAfter = Date.now() - start;
    const retryStart = Date.now();
    await rm(project, { recursive: true, force: true, maxRetries: 40, retryDelay: 50 });
    return `plain delete ${error.code} after ${failedAfter} ms, retry got through after ${Date.now() - retryStart} ms`;
  }
}

async function runNode(project: string, script: string, env: Record<string, string> = {}) {
  const child = spawn(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: project,
    env: { ...process.env, STORYBOOK_TELEMETRY_URL: 'http://127.0.0.1:9/event-log', ...env },
    stdio: 'ignore',
  });
  await once(child, 'exit');
}

const telemetry = pathToFileURL(join(DIST, 'telemetry/index.js')).href;

describe.runIf(BUILT && process.platform === 'win32')('windows delete diagnosis', () => {
  it('D1 fresh project with git, nothing run', async () => {
    const project = makeProject();
    expect.fail(`D1: ${await plainDelete(project)}`);
  });

  it('D2 fresh project without git, nothing run', async () => {
    const project = makeProject({ git: false });
    expect.fail(`D2: ${await plainDelete(project)}`);
  });

  it('D3 git grep, ls-files and config in the project', async () => {
    const project = makeProject();
    for (const args of [
      ['grep', '-l', 'composeStor'],
      ['ls-files'],
      ['config', '--get', 'remote.origin.url'],
    ]) {
      try {
        execFileSync('git', args, { cwd: project, stdio: 'ignore' });
      } catch {}
    }
    expect.fail(`D3: ${await plainDelete(project)}`);
  });

  it('D4 a node process that only starts and exits in the project', async () => {
    const project = makeProject();
    await runNode(project, 'process.exit()');
    expect.fail(`D4: ${await plainDelete(project)}`);
  });

  it('D5 a command that collects the metadata, sends nothing', async () => {
    const project = makeProject();
    await runNode(
      project,
      `const t = await import(${JSON.stringify(telemetry)}); await t.getStorybookMetadata('.storybook'); process.exit();`
    );
    expect.fail(`D5: ${await plainDelete(project)}`);
  });

  it('D6 a command that sends an event, as the contract test does', async () => {
    const project = makeProject();
    await runNode(
      project,
      `const t = await import(${JSON.stringify(telemetry)}); await t.setTelemetryEnabled(true); await t.telemetry('dev', {}, { configDir: '.storybook', notify: false }); process.exit();`
    );
    expect.fail(`D6: ${await plainDelete(project)}`);
  });

  it('D7 the same, deleted 3 s later', async () => {
    const project = makeProject();
    await runNode(
      project,
      `const t = await import(${JSON.stringify(telemetry)}); await t.setTelemetryEnabled(true); await t.telemetry('dev', {}, { configDir: '.storybook', notify: false }); process.exit();`
    );
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect.fail(`D7: ${await plainDelete(project)}`);
  });
});
