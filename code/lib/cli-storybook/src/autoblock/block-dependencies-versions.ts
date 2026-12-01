import type { JsPackageManager } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import { major, minor } from 'semver';
import { dedent } from 'ts-dedent';

import { RENDERERS_REQUIRING_TYPESCRIPT } from '../automigrate/helpers/docgen-typescript.ts';
import { getRendererName } from '../automigrate/helpers/mainConfigFile.ts';
import { type BlockerMessage, createBlocker } from './types.ts';
import { type OutdatedPackage, findOutdatedPackages } from './utils.ts';

const minimalVersionsMap = {
  '@angular/core': '21.0.0',
  next: '15.0.0',
  preact: '10.9.0',
  react: '18.0.0',
  'react-dom': '18.0.0',
  svelte: '5.0.0',
  vue: '3.0.0',
  vite: '6.3.0',
} as const;

const conditionalVersionsMap = {
  vitest: { gatedBy: '@storybook/addon-vitest', minimumVersion: '4.0.0' },
  '@sveltejs/kit': { gatedBy: '@storybook/sveltekit', minimumVersion: '3.0.0' },
} as const;

const isExperimentalReact = ({ packageName, installedVersion }: OutdatedPackage) =>
  (packageName === 'react' || packageName === 'react-dom') && installedVersion.startsWith('0.0.0');

const findOutdatedTypeScript = async (
  packageManager: JsPackageManager,
  mainConfig: StorybookConfigRaw
): Promise<OutdatedPackage[]> => {
  const renderer = getRendererName(mainConfig);
  // A TypeScript that only another dependency installed is not the project's to upgrade; the
  // typescript-dependency automigration adds one instead.
  if (
    !renderer ||
    !RENDERERS_REQUIRING_TYPESCRIPT.includes(renderer) ||
    !packageManager.isDependencyInstalled('typescript')
  ) {
    return [];
  }
  // A workspace package can pin its own TypeScript below the one at the workspace root.
  return findOutdatedPackages(
    { typescript: '5.9.0' },
    { packageManager, cwd: packageManager.instanceDir }
  );
};

/** Conditional floors apply only when their gating package is installed. */
const findOutdatedGatedPackages = async (
  packageManager: JsPackageManager
): Promise<OutdatedPackage[]> => {
  try {
    const installedGates = await Promise.all(
      Object.entries(conditionalVersionsMap).map(
        async ([packageName, { gatedBy, minimumVersion }]) => {
          const gateVersion = await packageManager.getInstalledVersion(gatedBy);
          return gateVersion ? ([packageName, minimumVersion] as const) : null;
        }
      )
    );

    const gatedVersions = Object.fromEntries(installedGates.filter((gate) => gate !== null));

    return await findOutdatedPackages(gatedVersions, { packageManager });
  } catch {
    // If we can't determine the versions, don't block on them.
    return [];
  }
};

export const blocker = createBlocker({
  id: 'dependenciesVersions',
  async check({ packageManager, mainConfig }) {
    const outdated = await Promise.all([
      findOutdatedPackages(minimalVersionsMap, { packageManager }),
      findOutdatedTypeScript(packageManager, mainConfig),
      findOutdatedGatedPackages(packageManager),
    ]);

    // React experimental/canary builds use 0.0.0 versions even though they provide the supported
    // modern root API, so their version string must not block the upgrade.
    const blocking = outdated.flat().filter((item) => !isExperimentalReact(item));

    return blocking.length > 0 ? blocking : false;
  },
  log(outdated: OutdatedPackage[]) {
    return outdated.map(logOutdatedPackage);
  },
  telemetry(outdated) {
    return outdated.map(
      ({ packageName, installedVersion }) =>
        `${packageName}@${major(installedVersion)}.${minor(installedVersion)}`
    );
  },
});

function logOutdatedPackage(data: OutdatedPackage): BlockerMessage {
  switch (data.packageName) {
    case '@angular/core':
      return {
        title: 'Require Angular v21 and up',
        message: dedent`
          Support for Angular < 21 has been removed.
          Please see the migration guide for more information:
        `,
        link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#angular-requires-angular-21-or-higher',
      };
    case 'next':
      return {
        title: 'Next.js 15 support removed',
        message: dedent`
          Support for Next.js < 15 has been removed.
          Please see the migration guide for more information:
        `,
        link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#nextjs-require-v15-and-up',
      };
    case '@sveltejs/kit':
      return {
        title: 'Require SvelteKit v3 and up',
        message: dedent`
          Support for SvelteKit < 3 has been removed.
          Run \`npx sv migrate sveltekit-3\` to upgrade SvelteKit first, then upgrade Storybook.
          Please see the migration guide for more information:
        `,
        link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#sveltekit-require-v3-and-up',
      };
    case 'vitest':
      return {
        title: 'Vitest 4 required by @storybook/addon-vitest',
        message: dedent`
          The addon requires Vitest 4.0.0 or higher. You are currently using Vitest ${data.installedVersion}.

          Please upgrade Vitest to 4.0.0 or higher before upgrading Storybook:
          1. Update vitest (and any @vitest/* packages) in your project to version 4
          2. Run your test suite to verify the migration
        `,
        link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#vitest-addon-requires-vitest-40-or-higher',
      };
    case 'typescript':
      return {
        title: 'TypeScript 5.9 or newer required',
        message: dedent`
          Storybook 11 requires TypeScript 5.9 or newer. You are currently using TypeScript ${data.installedVersion}.
          Upgrade TypeScript first, then run your project's type check.
          Please see the migration guide for more information:
        `,
        link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#typescript-59-or-newer',
      };
    case 'react':
    case 'react-dom':
      return {
        title: 'React 18 or newer required',
        message: dedent`
          Support for React < 18 has been removed.
          Please see the migration guide for more information:
        `,
        link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#react-require-v18-and-up',
      };
    case 'vite':
      return {
        title: 'Vite 6.3 or newer required',
        message: dedent`
          Support for Vite < 6.3.0 has been removed.
          You are currently using Vite ${data.installedVersion}.
          Please see the migration guide for more information:
        `,
        link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#vite-requires-vite-63-or-higher',
      };
    default:
      return {
        title: `${data.packageName} version < ${data.minimumVersion} support removed`,
        message: dedent`
          Support for ${data.packageName} version < ${data.minimumVersion} has been removed.
          Storybook needs a minimum version of ${data.minimumVersion}, but you have version ${data.installedVersion}.
        `,
      };
  }
}
