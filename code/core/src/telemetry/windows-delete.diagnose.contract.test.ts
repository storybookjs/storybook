// TEMPORARY: finds out what keeps a project directory busy on the Windows CI runner after a
// command that started a detached child. Each test fails on purpose with what it saw, so the result
// shows in the CI test report.
import { describe, expect, it } from 'vitest';

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { join, parse } from 'pathe';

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

// A command in the project that starts a detached child living 3 s, then exits.
async function command(project: string, spawnCode: string) {
  const root = JSON.stringify(parse(process.execPath).root);
  const script = `
    const { spawn } = require('node:child_process');
    const root = ${root};
    ${spawnCode}
    child.unref();
    child.channel?.unref?.();
    process.exit();
  `;
  const parent = spawn(process.execPath, ['--eval', script], { cwd: project, stdio: 'ignore' });
  await once(parent, 'exit');
}

const sleeper = `[ '--eval', 'setTimeout(() => {}, 3000)' ]`;

describe.runIf(process.platform === 'win32')('windows delete diagnosis 2', () => {
  it('D8 child with ipc, started at the root', async () => {
    const project = mkdtempSync(join(tmpdir(), 'sb-diag-'));
    await command(
      project,
      `const child = spawn(process.execPath, ${sleeper}, { cwd: root, detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true });`
    );
    expect.fail(`D8: ${await plainDelete(project)}`);
  });

  it('D9 child without ipc, stdio ignored, started at the root', async () => {
    const project = mkdtempSync(join(tmpdir(), 'sb-diag-'));
    await command(
      project,
      `const child = spawn(process.execPath, ${sleeper}, { cwd: root, detached: true, stdio: 'ignore', windowsHide: true });`
    );
    expect.fail(`D9: ${await plainDelete(project)}`);
  });

  it('D10 child with ipc, the command moved to the root around the spawn', async () => {
    const project = mkdtempSync(join(tmpdir(), 'sb-diag-'));
    await command(
      project,
      `const here = process.cwd(); process.chdir(root); const child = spawn(process.execPath, ${sleeper}, { cwd: root, detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true }); process.chdir(here);`
    );
    expect.fail(`D10: ${await plainDelete(project)}`);
  });

  it('D11 child with ipc, started in the project, as on next', async () => {
    const project = mkdtempSync(join(tmpdir(), 'sb-diag-'));
    await command(
      project,
      `const child = spawn(process.execPath, ${sleeper}, { detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true });`
    );
    expect.fail(`D11: ${await plainDelete(project)}`);
  });

  it('D12 no child', async () => {
    const project = mkdtempSync(join(tmpdir(), 'sb-diag-'));
    await command(project, `const child = { unref() {} };`);
    expect.fail(`D12: ${await plainDelete(project)}`);
  });
});
