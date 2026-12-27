import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { afterEach, expect, it } from 'vitest';

import { join } from 'pathe';

import { loadNuxtConfig } from './loadNuxtConfig.ts';

let root: string;

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

it("loads the config with the Kit of the project's Nuxt and leaves .env alone", async () => {
  // Node resolves Kit from the project on disk, which memfs cannot serve.
  root = realpathSync(mkdtempSync(join(tmpdir(), 'storybook-nuxt-')));
  const nuxt = join(root, 'node_modules/nuxt');
  const kit = join(nuxt, 'node_modules/@nuxt/kit');
  mkdirSync(kit, { recursive: true });
  writeFileSync(join(nuxt, 'package.json'), '{ "name": "nuxt" }');
  writeFileSync(join(kit, 'package.json'), '{ "name": "@nuxt/kit", "main": "index.mjs" }');
  writeFileSync(
    join(kit, 'index.mjs'),
    'export const loadNuxtConfig = async (options) => options;'
  );

  await expect(loadNuxtConfig(root)).resolves.toEqual({ cwd: root, dotenv: false });
});
