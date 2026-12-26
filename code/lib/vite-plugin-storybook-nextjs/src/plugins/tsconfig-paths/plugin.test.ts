import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'pathe';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { type Plugin, createServer } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

import { vitePluginTsconfigPaths } from './plugin.ts';

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'storybook-tsconfig-paths-'));
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src/Button.ts'), 'export default 1;');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function resolve(plugins: Plugin[], id: string) {
  let calls = 0;
  const server = await createServer({
    root,
    configFile: false,
    server: { middlewareMode: true, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'fail-on-recursion',
        enforce: 'pre',
        resolveId() {
          // Fail before a regression can exhaust the test worker's memory.
          if (++calls > 20) {
            throw new Error('Recursive path mapping');
          }
        },
      },
      ...plugins,
    ],
  });

  try {
    return await server.pluginContainer.resolveId(id, join(root, 'src/story.ts'));
  } finally {
    await server.close();
  }
}

it('keeps Next.js aliases when the project plugin targets a different tsconfig', async () => {
  await mkdir(join(root, 'ui'));
  await writeFile(join(root, 'ui/tsconfig.json'), '{}');
  await writeFile(
    join(root, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } })
  );

  const project = tsconfigPaths({ root, projects: ['ui/tsconfig.json'] });
  const storybook = vitePluginTsconfigPaths(root, join(root, 'tsconfig.json'));
  const result = await resolve([project, storybook], '@/Button');
  expect(result?.id).toBe(join(root, 'src/Button.ts'));
});

it.each(['alias', 'plugin'])(
  'resolves a second Next.js path after redirecting via %s',
  async (kind) => {
    const config = join(root, 'tsconfig.json');
    await writeFile(config, JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }));
    const target = /^.*[\\/]src[\\/]redirect$/;
    const redirect: Plugin = {
      name: 'redirect',
      config() {
        if (kind === 'alias') {
          return { resolve: { alias: [{ find: target, replacement: '@/Button' }] } };
        }
      },
      resolveId(id, importer, options) {
        if (kind === 'plugin' && target.test(id)) {
          return this.resolve('@/Button', importer, { ...options });
        }
      },
    };

    const result = await resolve([vitePluginTsconfigPaths(root, config), redirect], '@/redirect');
    expect(result?.id).toBe(join(root, 'src/Button.ts'));
  }
);

it.each(['project', 'storybook'])(
  'stops recursive wildcard mappings with another %s plugin',
  async (kind) => {
    const config = join(root, 'tsconfig.json');
    await writeFile(config, JSON.stringify({ compilerOptions: { paths: { '*': ['./src/*'] } } }));
    const first =
      kind === 'project' ? tsconfigPaths({ root }) : vitePluginTsconfigPaths(root, config);

    expect(
      await resolve([first, vitePluginTsconfigPaths(root, config)], 'missing-package')
    ).toBeNull();
  }
);
