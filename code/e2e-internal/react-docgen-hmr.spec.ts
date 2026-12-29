import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';
import { dedent } from 'ts-dedent';

const counter = (description: string, label = 'Count') => dedent`
  import { useState } from 'react';

  /** ${description} */
  export function Counter() {
    const [count, setCount] = useState(0);
    return <button onClick={() => setCount(count + 1)}>${label}: {count}</button>;
  }
`;

test.describe('React builder docgen', () => {
  test('refreshes Docs and preserves state on implementation edits', async ({ page }, testInfo) => {
    test.setTimeout(120_000);

    // The shared internal Storybook uses server docgen. Run the builder path in a private project.
    const component = testInfo.outputPath('Counter.tsx');
    await writeFile(
      testInfo.outputPath('package.json'),
      JSON.stringify({ name: 'react-docgen-hmr', type: 'module', private: true })
    );
    await writeFile(component, counter('Initial description'));
    await writeFile(
      testInfo.outputPath('Counter.stories.tsx'),
      dedent`
        import { Counter } from './Counter';
        export default { title: 'Counter', component: Counter, tags: ['autodocs'] };
        export const Default = {};
      `
    );
    await writeFile(
      testInfo.outputPath('vite.config.ts'),
      dedent`
        import react from '@vitejs/plugin-react';
        export default { plugins: [react()] };
      `
    );
    await mkdir(testInfo.outputPath('.storybook'));
    await writeFile(
      testInfo.outputPath('.storybook/main.ts'),
      dedent`
        export default {
          framework: '@storybook/react-vite',
          stories: ['../Counter.stories.tsx'],
          addons: ['@storybook/addon-docs'],
          features: { docgenServer: false },
          typescript: { reactDocgen: 'react-docgen' },
        };
      `
    );

    const host = '127.0.0.1';
    const { getServerPort } = await import('storybook/internal/core-server');
    const port = await getServerPort(undefined, { host });
    const url = `http://${host}:${port}`;
    const cli = require.resolve('storybook/internal/bin/dispatcher');
    const server = spawn(
      process.execPath,
      [
        cli,
        'dev',
        '--ci',
        '--host',
        host,
        '--port',
        String(port),
        '--exact-port',
        '--disable-telemetry',
      ],
      { cwd: testInfo.outputDir, stdio: 'inherit' }
    );
    await once(server, 'spawn');
    const stopped = once(server, 'close');

    try {
      await expect
        .poll(
          async () => {
            if (server.exitCode !== null || server.signalCode) {
              throw new Error(
                `Storybook exited before startup (${server.signalCode ?? server.exitCode})`
              );
            }
            return fetch(`${url}/index.json`, { method: 'HEAD' }).then(
              (response) => response.ok,
              () => false
            );
          },
          { timeout: 30_000 }
        )
        .toBe(true);
      await page.goto(`${url}/iframe.html?id=counter--docs&viewMode=docs`);
      await expect(page.getByText('Initial description', { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      const timeOrigin = await page.evaluate(() => performance.timeOrigin);

      await writeFile(component, counter('First edit'));
      await expect(page.getByText('First edit', { exact: true })).toBeVisible();
      await writeFile(component, counter('Second edit'));
      await expect(page.getByText('Second edit', { exact: true })).toBeVisible();

      await page.getByRole('button', { name: 'Count: 0' }).click({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Count: 1' })).toBeVisible();
      await writeFile(component, counter('Second edit', 'Total'));
      await expect(page.getByRole('button', { name: 'Total: 1' })).toBeVisible();
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
    } finally {
      server.kill();
      await stopped;
    }
  });
});
