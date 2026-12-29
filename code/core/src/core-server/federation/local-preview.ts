import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { logger } from 'storybook/internal/node-logger';
import type {
  NormalizedStoriesSpecifier,
  ServerApp,
  StoryIndex,
  StorybookConfigRaw,
} from 'storybook/internal/types';

import detectPort from 'detect-port';

import type { indexLocalProject } from './registry.ts';
import { watchLocalIndex } from './watch-local-index.ts';

export function registerLocalProject(
  app: ServerApp,
  id: string,
  root: string,
  index: StoryIndex,
  overrides: Record<string, string>,
  federation: StorybookConfigRaw['federation'],
  specifiers: NormalizedStoriesSpecifier[],
  inspect: typeof indexLocalProject,
  onIndexChanged: () => void
) {
  const path = '/__federation/local/' + id;
  let child: ChildProcess | undefined;
  let ready: Promise<string> | undefined;
  let closed = false;
  const stop = () => child?.kill();
  const stopWatching = watchLocalIndex(
    root,
    specifiers,
    (next) => {
      index = next;
      onIndexChanged();
    },
    inspect
  );
  async function start() {
    const require = createRequire(resolve(root, 'package.json'));
    const pkg = require('storybook/package.json');
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.storybook;
    const cli = resolve(dirname(require.resolve('storybook/package.json')), bin);
    const port = await detectPort(0);
    assert(!closed && port, 'Cannot start preview');
    const origin = 'http://127.0.0.1:' + port;
    // Keep workspace paths out of the STORYBOOK_ prefix exposed to browser code.
    const env: NodeJS.ProcessEnv = { ...process.env, SB_INTERNAL_FEDERATION_PREVIEW: '1' };
    if (Object.keys(overrides).length) {
      env.SB_INTERNAL_FEDERATION_OVERRIDES = JSON.stringify({
        overrides: Object.fromEntries(
          Object.entries(overrides).map(([name, dir]) => [name, resolve(dir)])
        ),
        provides: federation?.provides,
      });
    }
    const processHandle = spawn(
      process.execPath,
      [
        cli,
        'dev',
        '--preview-only',
        '--ci',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--exact-port',
      ],
      { cwd: root, stdio: 'inherit', env }
    );
    child = processHandle;
    process.once('exit', stop);
    processHandle.once('exit', () => {
      process.off('exit', stop);
      if (child === processHandle) {
        child = undefined;
        ready = undefined;
      }
    });
    await once(processHandle, 'spawn');
    const deadline = Date.now() + 60000;
    while (!closed && child === processHandle && Date.now() < deadline) {
      try {
        const response = await fetch(origin + '/index.json', { signal: AbortSignal.timeout(1500) });
        if (response.ok && (await response.json()).entries) return origin;
      } catch {
        /* The child has not bound its port yet. */
      }
      await delay(150);
    }
    processHandle.kill();
    assert.fail(`Preview for "${id}" failed to start`);
  }
  app.get(path + '/index.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(index));
  });
  app.post(path + '/start', async (req, res) => {
    if (
      req.headers['x-storybook-project'] !== id ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      ready ??= start();
      const url = await ready;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ url }));
    } catch (error) {
      ready = undefined;
      logger.warn(String(error));
      res.writeHead(503).end();
    }
  });
  return {
    url: '.' + path,
    async close() {
      closed = true;
      await stopWatching();
      if (child) {
        const exited = once(child, 'exit');
        const force = setTimeout(() => child?.kill('SIGKILL'), 3000);
        stop();
        await exited.finally(() => clearTimeout(force));
      }
    },
  };
}
