import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

import { join } from 'pathe';

interface NuxtKit {
  loadNuxtConfig(options: { cwd: string; dotenv: false }): Promise<{ srcDir: string }>;
}

// Resolve Kit from the project's Nuxt installation, including with isolated dependencies.
export async function loadNuxtConfig(cwd: string) {
  const projectRequire = createRequire(join(cwd, 'package.json'));
  const nuxtRequire = createRequire(projectRequire.resolve('nuxt/package.json'));
  const kit: NuxtKit = await import(pathToFileURL(nuxtRequire.resolve('@nuxt/kit')).href);
  // Kit would otherwise copy the project's .env into the environment of every later init step.
  return kit.loadNuxtConfig({ cwd, dotenv: false });
}
