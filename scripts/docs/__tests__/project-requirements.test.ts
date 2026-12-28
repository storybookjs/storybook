import { readFile } from 'node:fs/promises';

import { join } from 'pathe';
import { findMinimumForRange, normalize } from 'verkit';
import { describe, expect, it } from 'vitest';

import { MIN_SUPPORTED_NODE_VERSIONS } from '../../../code/core/src/common/node-version.ts';
import { CODE_DIRECTORY, ROOT_DIRECTORY } from '../../utils/constants.ts';

const PACKAGE_REQUIREMENTS = [
  ['Angular', 'frameworks/angular', '@angular/core'],
  ['Next.js', 'frameworks/nextjs-vite', 'next'],
  ['Preact', 'renderers/preact', 'preact'],
  ['React', 'renderers/react', 'react'],
  ['React Native', 'frameworks/react-native-web-vite', 'react-native'],
  ['React Native Web', 'frameworks/react-native-web-vite', 'react-native-web'],
  ['Svelte', 'renderers/svelte', 'svelte'],
  ['SvelteKit', 'frameworks/sveltekit', '@sveltejs/kit'],
  ['TypeScript', 'renderers/react', 'typescript'],
  ['Vite', 'builders/builder-vite', 'vite'],
  ['Vitest', 'addons/vitest', 'vitest'],
  ['Vue', 'renderers/vue3', 'vue'],
  ['Webpack', 'builders/builder-webpack5', 'webpack'],
] as const;

const readRequirements = async () => {
  const page = await readFile(join(ROOT_DIRECTORY, 'docs/get-started/install.mdx'), 'utf8');
  const section = page.split('## Project requirements')[1].split('</div>')[0];
  return new Map(
    [...section.matchAll(/^- (.+?) (\d+(?:\.\d+)*)(?:\+| or newer)?$/gm)].map(
      ([, name, version]) => [name, version]
    )
  );
};

const readMinimum = async (packageDir: string, dependency: string) => {
  const manifest = JSON.parse(
    await readFile(join(CODE_DIRECTORY, packageDir, 'package.json'), 'utf8')
  );
  const range = manifest.peerDependencies?.[dependency] ?? manifest.dependencies?.[dependency];
  return normalize(findMinimumForRange(range)!)!.replace(/(\.0)+$/, '');
};

describe('project requirements in docs/get-started/install.mdx', () => {
  it.each(PACKAGE_REQUIREMENTS)(
    'lists the minimum %s version that %s accepts',
    async (name, packageDir, dependency) => {
      const requirements = await readRequirements();

      expect(requirements.get(name)).toBe(await readMinimum(packageDir, dependency));
    }
  );

  it('lists the minimum Node.js version that the CLI accepts', async () => {
    const requirements = await readRequirements();
    const [{ major, minor }] = MIN_SUPPORTED_NODE_VERSIONS;

    expect(requirements.get('Node.js')).toBe(`${major}.${minor}`);
  });
});
