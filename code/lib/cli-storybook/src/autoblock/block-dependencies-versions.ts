import { dedent } from 'ts-dedent';

import { type BlockerLogEntry, createBlocker } from './types.ts';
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

function formatDependencyBlocker(data: OutdatedPackage): BlockerLogEntry {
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

export const blocker = createBlocker<OutdatedPackage[], BlockerLogEntry[]>({
  id: 'dependenciesVersions',
  async check({ packageManager }) {
    const minimalOutdated: OutdatedPackage[] = (
      await findOutdatedPackages(minimalVersionsMap, {
        packageManager,
      })
    ).filter(
      // React experimental/canary builds use 0.0.0 versions even though they provide the supported
      // modern root API, so their version string must not block the upgrade.
      (entry) =>
        !(
          (entry.packageName === 'react' || entry.packageName === 'react-dom') &&
          entry.installedVersion?.startsWith('0.0.0')
        )
    );

    // Conditional floors apply only when their gating package is installed.
    const conditionalResults = await Promise.all(
      Object.entries(conditionalVersionsMap).map(
        async ([packageName, { gatedBy, minimumVersion }]) => {
          try {
            const gateVersion = await packageManager.getInstalledVersion(gatedBy);
            if (!gateVersion) {
              return [];
            }

            return await findOutdatedPackages(
              { [packageName]: minimumVersion },
              { packageManager }
            );
          } catch {
            // Isolate conditional lookup errors so other conditional checks still run.
            return [];
          }
        }
      )
    );
    const conditionalOutdated = conditionalResults.flat();

    const outdated = [...minimalOutdated, ...conditionalOutdated];
    return outdated.length > 0 ? outdated : false;
  },
  log(entries) {
    const seenMessages = new Set<string>();
    const results: BlockerLogEntry[] = [];
    for (const entry of entries) {
      const formatted = formatDependencyBlocker(entry);
      if (!seenMessages.has(formatted.message)) {
        seenMessages.add(formatted.message);
        results.push(formatted);
      }
    }
    return results;
  },
});
