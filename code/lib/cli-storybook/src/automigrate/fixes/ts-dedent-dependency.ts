import { getProjectRelativePath } from 'storybook/internal/common';

import type { CheckOptions, Fix } from '../types.ts';
import { crossesVersionBoundary } from '../helpers/versionBoundary.ts';

// Storybook 11 bundles `ts-dedent`, which Storybook 10 packages had as a dependency.
const removedIn = '11.0.0';

const IMPORTS_TS_DEDENT = /\b(?:from|import|require)\s*\(?\s*['"]ts-dedent['"]/;

const upgradesAcrossRemoval = ({ beforeVersion, storybookVersion, requested }: CheckOptions) =>
  requested ||
  (!!beforeVersion && crossesVersionBoundary(beforeVersion, storybookVersion, removedIn));

const findSourceFiles = async (cwd: string) => {
  // eslint-disable-next-line depend/ban-dependencies
  const { globby } = await import('globby');
  const scripts = '*.{js,jsx,ts,tsx,mjs,cjs,mts,cts,mdx,svelte,vue}';
  return globby([`**/${scripts}`, `**/.storybook/**/${scripts}`], {
    cwd,
    absolute: true,
    gitignore: true,
    ignore: ['**/node_modules/**', '**/dist/**', '**/storybook-static/**'],
    followSymbolicLinks: false,
  });
};

export const tsDedentDependency: Fix<{ importedBy: string }> = {
  id: 'ts-dedent-dependency',

  async check(options) {
    const { files, packageManager, storiesPaths } = options;
    if (!upgradesAcrossRemoval(options) || packageManager.isDependencyInstalled('ts-dedent')) {
      return null;
    }
    const sourceFiles = await findSourceFiles(packageManager.primaryPackageJson.operationDir);
    for (const path of new Set([...storiesPaths, ...sourceFiles])) {
      const code = await files.read(path).catch(() => '');
      if (IMPORTS_TS_DEDENT.test(code)) {
        return { importedBy: path };
      }
    }
    return null;
  },

  prompt(result) {
    const importer = result ? getProjectRelativePath(result.importedBy) : 'your project';
    return `Add ts-dedent to devDependencies, because ${importer} imports it and Storybook no longer installs it`;
  },

  async run({ packageManager }) {
    await packageManager.addDependencies({ type: 'devDependencies', skipInstall: true }, [
      'ts-dedent@^2.2.0',
    ]);
  },
};
