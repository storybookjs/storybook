import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Resolve Kit from the project's Nuxt installation, including with isolated dependencies.
export async function loadNuxtConfig(cwd: string): Promise<{ srcDir: string }> {
  const projectRequire = createRequire(join(cwd, 'package.json'));
  const nuxtRequire = createRequire(projectRequire.resolve('nuxt/package.json'));
  const kit = await import(pathToFileURL(nuxtRequire.resolve('@nuxt/kit')).href);
  return kit.loadNuxtConfig({ cwd });
}
