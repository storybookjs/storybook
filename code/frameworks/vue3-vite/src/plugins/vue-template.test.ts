import { describe, expect, it } from 'vitest';
import { normalize } from 'pathe';
import { createServer } from 'vite';

import { templateCompilation } from './vue-template.ts';

async function resolve(id: string) {
  const server = await createServer({
    root: import.meta.dirname,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    plugins: [await templateCompilation()],
  });
  try {
    const resolved = await server.environments.ssr.pluginContainer.resolveId(id);
    return resolved && normalize(resolved.id);
  } finally {
    await server.close();
  }
}

describe('templateCompilation', () => {
  it('resolves vue to the build that includes the template compiler', async () => {
    expect(await resolve('vue')).toMatch(/\/vue\/dist\/vue\.esm-bundler\.js$/);
  });

  it('resolves vue subpaths to the files of the vue package', async () => {
    expect(await resolve('vue/server-renderer')).toMatch(/\/vue\/server-renderer\/index\.mjs$/);
  });
});
