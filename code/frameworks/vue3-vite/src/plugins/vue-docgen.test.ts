import { resolve } from 'node:path';

import { expect, it } from 'vitest';

import type { VueDocgenEngine } from './vue-component-meta.ts';
import { vueDocgen } from './vue-docgen.ts';

it('names the component file relative to the working directory', async () => {
  const engine = {
    vueDocgenApi: async () => ({
      parse: async (id: string) => ({ displayName: 'Button', sourceFiles: [id] }),
    }),
  } as unknown as VueDocgenEngine;
  const plugin = await vueDocgen(engine);
  const { handler } = plugin.transform as {
    handler: (src: string, id: string) => Promise<{ code: string }>;
  };

  const { code } = await handler('const _sfc_main = {};', resolve('src/Button.vue'));

  expect(code).toContain('"sourceFiles":["src/Button.vue"]');
});
