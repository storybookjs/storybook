import { JsPackageManager, getProjectRelativePath } from 'storybook/internal/common';

import { dirname, isAbsolute, join, relative, resolve } from 'pathe';

import type { CheckOptions, Fix } from '../types.ts';
import { crossesVersionBoundary } from '../helpers/versionBoundary.ts';

// Storybook 10 packages depended on `ts-dedent`. In Storybook 11, most of them bundle it instead.
const removedIn = '11.0.0';

// `ts-dedent` or a subpath in an import, an export, `import(…)` or `require(…)`. A match inside a
// comment or a string also counts, which only costs a dependency the project may not need
const IMPORTS_TS_DEDENT = /\b(?:from|import|require)\s*\(?\s*['"`]ts-dedent(?:\/[^'"`]*)?['"`]/;

const SCRIPTS = '*.{js,jsx,ts,tsx,mjs,cjs,mts,cts,mdx,svelte,vue}';

const upgradesAcrossRemoval = ({ beforeVersion, storybookVersion, requested }: CheckOptions) =>
  requested ||
  (!!beforeVersion && crossesVersionBoundary(beforeVersion, storybookVersion, removedIn));

// `gitignore` keeps build output such as `build/` or `coverage/` out of the scan
const findSourceFiles = async (cwd: string) => {
  // eslint-disable-next-line depend/ban-dependencies
  const { globby } = await import('globby');
  return globby(`**/${SCRIPTS}`, {
    // `configDir` can be relative, and globby throws on a relative `cwd` with these options
    cwd: resolve(cwd),
    absolute: true,
    gitignore: true,
    ignore: ['**/node_modules/**', '**/dist/**', '**/storybook-static/**'],
    followSymbolicLinks: false,
  });
};

// The deepest package.json of the project that contains the file, so a workspace package that
// imports `ts-dedent` declares it itself
const packageJsonFor = (packageManager: JsPackageManager, file: string) => {
  const containing = packageManager.packageJsonPaths.filter((path) => {
    const inside = relative(dirname(path), file);
    return !inside.startsWith('..') && !isAbsolute(inside);
  });
  return (
    containing.sort((a, b) => b.length - a.length)[0] ??
    packageManager.primaryPackageJson.packageJsonPath
  );
};

export const tsDedentDependency: Fix<{ importedBy: string; packageJsonPath: string }> = {
  id: 'ts-dedent-dependency',

  async check(options) {
    const { files, packageManager, storiesPaths, configDir } = options;
    if (!upgradesAcrossRemoval(options) || packageManager.isDependencyInstalled('ts-dedent')) {
      return null;
    }
    const { operationDir } = packageManager.primaryPackageJson;
    // The stories and the config first, so a project that imports `ts-dedent` there skips the scan
    const batches = [
      async () => storiesPaths,
      () => findSourceFiles(configDir ?? join(operationDir, '.storybook')),
      () => findSourceFiles(operationDir),
    ];
    const read = new Set<string>();
    for (const batch of batches) {
      for (const path of await batch()) {
        if (read.has(path)) {
          continue;
        }
        read.add(path);
        const code = await files.read(path).catch(() => '');
        if (IMPORTS_TS_DEDENT.test(code)) {
          return { importedBy: path, packageJsonPath: packageJsonFor(packageManager, path) };
        }
      }
    }
    return null;
  },

  prompt(result) {
    if (!result) {
      return 'Add ts-dedent to devDependencies, because your project imports it and Storybook packages no longer depend on it';
    }
    const { importedBy, packageJsonPath } = result;
    return `Add ts-dedent to devDependencies in ${getProjectRelativePath(packageJsonPath)}, because ${getProjectRelativePath(importedBy)} imports it and Storybook packages no longer depend on it`;
  },

  async run({ packageManager, result }) {
    await packageManager.addDependencies(
      {
        type: 'devDependencies',
        skipInstall: true,
        packageJsonInfo: JsPackageManager.getPackageJsonInfo(result.packageJsonPath),
      },
      ['ts-dedent@^2.2.0']
    );
  },
};
