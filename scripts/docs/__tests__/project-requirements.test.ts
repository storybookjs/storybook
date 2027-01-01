import { readFile } from 'node:fs/promises';

import { join } from 'pathe';
import { findMinimumForRange } from 'verkit';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  MIN_SUPPORTED_NODE_VERSIONS,
  formatMinVersion,
} from '../../../code/core/src/common/node-version.ts';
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
  const section = /^## Project requirements$(.+?)<\/div>/ms.exec(page)?.[1];
  if (!section) {
    throw new Error('docs/get-started/install.mdx has no "Project requirements" list');
  }
  return new Map(
    [...section.matchAll(/^- (.+) (\d+(?:\.\d+)*\+)$/gm)].map(([, name, version]) => [
      name,
      version,
    ])
  );
};

const readMinimum = async (packageDir: string, dependency: string) => {
  const manifest = JSON.parse(
    await readFile(join(CODE_DIRECTORY, packageDir, 'package.json'), 'utf8')
  );
  const range = manifest.peerDependencies?.[dependency] ?? manifest.dependencies?.[dependency];
  const minimum = range && findMinimumForRange(range);
  if (!minimum) {
    throw new Error(`${packageDir}/package.json has no version range for ${dependency}`);
  }
  return formatMinVersion(minimum);
};

describe('project requirements in docs/get-started/install.mdx', () => {
  let requirements: Map<string, string>;

  beforeAll(async () => {
    requirements = await readRequirements();
  });

  it.each(PACKAGE_REQUIREMENTS)(
    'lists the minimum %s version that %s accepts',
    async (name, packageDir, dependency) => {
      expect(requirements.get(name)).toBe(await readMinimum(packageDir, dependency));
    }
  );

  it('lists the minimum Node.js version that the CLI accepts', () => {
    expect(requirements.get('Node.js')).toBe(formatMinVersion(MIN_SUPPORTED_NODE_VERSIONS[0]));
  });
});
