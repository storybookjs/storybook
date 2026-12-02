import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

import { join } from 'pathe';

import { unhashedProjectId } from './anonymous-id.ts';
import { oneWayHash } from './one-way-hash.ts';
import type { TelemetryEvent } from './types.ts';

const TELEMETRY = join(import.meta.dirname, '../../dist/telemetry/index.js');
const BUILT = existsSync(TELEMETRY);
const REMOTE = 'https://example.com/acme/project.git';

let endpoint: Server;
let url: string;
let events: TelemetryEvent[];
let project: string;

beforeAll(async () => {
  endpoint = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      events.push(JSON.parse(body));
      response.end('{}');
    });
  }).listen(0, '127.0.0.1');
  await once(endpoint, 'listening');
  url = `http://127.0.0.1:${(endpoint.address() as AddressInfo).port}/event-log`;
});

afterAll(async () => {
  endpoint.closeAllConnections();
  await new Promise((resolve) => endpoint.close(resolve));
});

beforeEach(() => {
  events = [];
  project = mkdtempSync(join(tmpdir(), 'sb-telemetry-'));
  mkdirSync(join(project, '.storybook'));
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({
      type: 'module',
      devDependencies: { storybook: '^10.1.0', '@storybook/react-vite': '^10.1.0' },
    })
  );
  writeFileSync(
    join(project, '.storybook/main.js'),
    "export default { stories: [], framework: '@storybook/react-vite', addons: ['@storybook/addon-docs'] };"
  );
  writeFileSync(join(project, '.storybook/preview.js'), 'export default { globalTypes: {} };');
  execFileSync('git', ['init', '--quiet'], { cwd: project });
  execFileSync('git', ['remote', 'add', 'origin', REMOTE], { cwd: project });

  return () => rm(project, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
});

// What a command does: send one event with metadata through the built package, then exit.
async function runCommand(env: Record<string, string> = {}) {
  const script = `
    const { setTelemetryEnabled, telemetry } = await import(${JSON.stringify(pathToFileURL(TELEMETRY).href)});
    await setTelemetryEnabled(true);
    await telemetry('dev', {}, { configDir: '.storybook', notify: false });
    process.exit();
  `;
  const command = spawn(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: project,
    env: { ...process.env, STORYBOOK_TELEMETRY_URL: url, ...env },
    stdio: 'ignore',
  });
  const [exitCode] = await once(command, 'exit');
  expect(exitCode).toBe(0);
}

async function received() {
  await expect.poll(() => events.length, { timeout: 20_000, interval: 50 }).toBe(1);
  return events[0];
}

describe('the built sender', () => {
  it.runIf(process.env.CI)('is built before this suite runs', () => {
    expect(BUILT).toBe(true);
  });

  // On Windows the command collects them itself, so there is no sender to compare it with
  it.runIf(BUILT && process.platform !== 'win32')(
    'adds the metadata and the anonymous project id that the command used to add itself',
    async () => {
      await runCommand();
      const completed = await received();

      events = [];
      // With debugging on, the command collects them itself, as before the sender did
      await runCommand({ STORYBOOK_TELEMETRY_DEBUG: '1' });
      const collectedHere = await received();

      expect(completed.context.anonymousId).toBe(oneWayHash(unhashedProjectId(REMOTE, '')));
      expect(completed.metadata).toMatchObject({
        framework: { name: '@storybook/react-vite' },
        addons: { '@storybook/addon-docs': expect.anything() },
        preview: { usesGlobals: true },
      });
      expect({ ...completed.metadata, generatedAt: 0 }).toEqual({
        ...collectedHere.metadata,
        generatedAt: 0,
      });
      expect(completed.context).toEqual(collectedHere.context);
    },
    60_000
  );

  it.runIf(BUILT)(
    'lets a script delete the project right after the command, and still posts the event',
    async () => {
      await runCommand();
      if (process.platform === 'win32') {
        // Windows cannot delete it while any process the command started is alive, the sender too
        await rm(project, { recursive: true, maxRetries: 20, retryDelay: 50 });
      } else {
        rmSync(project, { recursive: true });
      }

      const event = await received();
      expect(event.eventType).toBe('dev');
      // Either complete, or marked as an event whose metadata could not be collected
      expect(event.metadata ?? event.payload.metadataErrorMessage).toBeDefined();
      expect(existsSync(project)).toBe(false);
    },
    60_000
  );
});
