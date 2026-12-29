import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { expect, test } from '@playwright/test';

async function startWorkspace(root: string) {
  const cli = resolve('core/dist/bin/core.js');
  const env = { ...process.env, STORYBOOK_DISABLE_TELEMETRY: '1' };
  async function write(file: string, source: string) {
    const path = join(root, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
  }

  // Build an actual consumer so the manifest, import map and manager all use production paths.
  await write('package.json', '{"name":"workspace","private":true}');
  await write(
    '.storybook/main.ts',
    `
    import { defineMain } from 'storybook/node';
    export default defineMain({
      features: { experimental_federation: true },
      projects: [{id:'published', staticDir:'./static'}, {id:'checkout', root:'./app'}],
      overrides: { ui: './ui', 'ui/theme':'./ui' },
    });
  `
  );
  await write('app/package.json', '{"name":"app","dependencies":{"ui":"^1"}}');
  await write(
    'app/.storybook/main.ts',
    `export default {
    framework:'@storybook/react-vite', stories:['../*.stories.js'],
    features:{experimental_federation:true}, federation:{dependencies:['ui','ui/theme']},
  };`
  );
  await write(
    'app/Button.stories.js',
    `
    import { createElement } from 'react';
    import { Button } from 'ui';
    import { Theme } from 'ui/theme';
    export default {title:'Button'};
    export const Example = {render: () => createElement(Theme.Provider, {value:'Shared'}, createElement(Button))};
  `
  );
  // Both subpaths must use the same context object and the consumer's React instance.
  const pkg = JSON.stringify({
    name: 'ui',
    version: '1.0.0',
    type: 'module',
    style: './release.css',
    exports: { '.': './index.js', './theme': './theme.js' },
    peerDependencies: { react: '*' },
  });
  const component = `
    import { createElement, useContext } from 'react';
    import { Theme } from './theme.js';
    export function Button() { return createElement('button', null, useContext(Theme) + ' Installed'); }
  `;
  for (const dir of ['app/node_modules/ui', 'ui']) {
    await write(dir + '/package.json', pkg);
    await write(
      dir + '/theme.js',
      "import {createContext} from 'react'; export const Theme = createContext('Disconnected');"
    );
  }
  await write('app/node_modules/ui/index.js', component);
  await write('ui/release.css', 'button { display: none !important }');
  await write('ui/source.css', 'button { border-radius: 23px }');
  const live = "import './source.css';" + component.replace('Installed', 'Live');
  await write('ui/index.js', live);
  await promisify(execFile)(process.execPath, [cli, 'build', '--quiet', '-o', '../static'], {
    cwd: join(root, 'app'),
    env,
  });

  const host = '127.0.0.1';
  const probe = createServer().listen(0, host);
  await once(probe, 'listening');
  const address = probe.address();
  await new Promise<void>((done) => probe.close(() => done()));
  if (!address || typeof address === 'string') throw new Error('Expected a TCP port');
  const { port } = address;
  const origin = 'http://' + host + ':' + port;
  // Isolate watcher output to verify real signal shutdown without touching other builds.
  const temp = join(root, 'tmp');
  await mkdir(temp);
  const providerOutputs = async () =>
    (await readdir(temp)).filter((name) => name.startsWith('storybook-provider-'));
  const server = spawn(
    process.execPath,
    [cli, 'dev', '--ci', '--host', host, '--port', String(port), '--exact-port'],
    { cwd: root, env: { ...env, TMPDIR: temp, TEMP: temp, TMP: temp }, stdio: 'inherit' }
  );
  async function close() {
    if (server.exitCode === null && !server.signalCode) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
  }
  return { origin, close, write, live, providerOutputs };
}

async function checkSignalCleanup(providerOutputs: () => Promise<string[]>) {
  // Windows terminates the process without dispatching SIGTERM.
  if (process.platform === 'win32') return;
  expect(await providerOutputs()).toStrictEqual([]);
}

test.describe('Federation without a root framework', () => {
  test('shares React context across package entries, validates edits and reloads a silent child', async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { origin, close, write, live, providerOutputs } = await startWorkspace(
      info.outputPath('workspace')
    );
    try {
      await expect
        .poll(
          async () =>
            fetch(origin + '/__federation/projects.json')
              .then((r) => r.ok)
              .catch(() => false),
          { timeout: 30000 }
        )
        .toBe(true);
      const tool = (label: string) =>
        page.getByRole('button', { name: 'Federation: ' + label, exact: true });
      const published = page.frameLocator('#storybook-ref-published');
      await page.goto(origin + '/?path=/project/published/story/button--example');
      const button = published.getByRole('button', { name: 'Shared Live' });
      await expect(button).toBeVisible({ timeout: 15000 });
      await expect(button).toHaveCSS('border-radius', '23px');
      await tool('Live').click();
      await expect(page.getByText('index.js', { exact: true })).toBeVisible();
      await expect(page.getByText('theme.js', { exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await write('ui/index.js', "export const renamed = 'Broken';");
      await expect(tool('Blocked')).toBeVisible();
      await expect(published.getByText(/missing required exports: Button/)).toBeVisible();
      await tool('Blocked').click();
      await page.getByText('View original', { exact: true }).click();
      await expect(published.getByRole('button', { name: 'Shared Installed' })).toBeVisible();
      await write('ui/index.js', live);
      await tool('Original').click();
      await page.getByText('Retry overrides', { exact: true }).click();
      await expect(button).toBeVisible();

      // Simulate a child which bound its port but never opened the manager channel.
      await page.route(
        '**/iframe.html?**',
        (route) => route.fulfill({ contentType: 'text/html', body: 'Silent child' }),
        { times: 1 }
      );
      await page.goto(origin + '/?path=/project/checkout/story/button--example');
      const local = page.frameLocator('#storybook-ref-checkout');
      await expect(local.getByText('Silent child')).toBeVisible({ timeout: 20000 });
      await page.getByRole('button', { name: 'Reload preview', exact: true }).click();
      await expect(local.getByRole('button', { name: 'Shared Live' })).toBeVisible({
        timeout: 15000,
      });
      expect((await providerOutputs()).length).toBeGreaterThan(0);
    } finally {
      await close();
    }
    await checkSignalCleanup(providerOutputs);
  });
});
