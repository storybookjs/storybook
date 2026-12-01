import semver from 'semver';
import { dedent } from 'ts-dedent';

/** What the upgrade blocker, the doctor and the dev startup warning tell about a removed package. */
export interface RemovalNotice {
  /** The upgrade telemetry reports this id, so keep it stable when moving a removal here. */
  blockerId: string;
  title: string;
  message: string;
}

/**
 * Packages deprecated, removed, or both across Storybook releases, with their migration story. An
 * entry without `minVersion` skips the deprecation stage and starts at its removal.
 */
export interface DeprecatedPackageEntry {
  /** The first Storybook version that deprecates the packages. */
  minVersion?: string;
  deprecations: string[];
  /** Where the deprecation or removal is documented. */
  url: string;
  /**
   * The Storybook version that removes the packages. From it the doctor, the upgrade blockers and
   * the dev startup warning treat the packages as removed, which needs `removal`.
   */
  removalVersion?: string;
  removal?: RemovalNotice;
  /** The automigration that moves a project off the packages, when one exists. */
  automigrateFixId?: string;
}

/**
 * Every deprecation and removal the CLI reports, with the version it starts at and how to migrate.
 * The doctor, the upgrade blockers and the dev startup warning read from here; keep new
 * deprecations and removals in this one table.
 */
export const deprecatedPackages: DeprecatedPackageEntry[] = [
  {
    minVersion: '6.0.0-alpha.0',
    url: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#60-deprecations',
    deprecations: [
      '@storybook/addon-notes',
      '@storybook/addon-info',
      '@storybook/addon-contexts',
      '@storybook/addon-options',
      '@storybook/addon-centered',
    ],
  },
  {
    minVersion: '11.0.0',
    url: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#nextjs-storybooknextjs-is-deprecated',
    deprecations: ['@storybook/nextjs'],
    removalVersion: '12.0.0',
    removal: {
      blockerId: 'nextjs',
      title: 'Next.js framework: support removed',
      message: dedent`
        @storybook/nextjs is removed in Storybook 12.

        Migrate to @storybook/nextjs-vite by running \`npx storybook automigrate nextjs-to-nextjs-vite\`.
      `,
    },
    // The id of the `storybook automigrate` migration, mirrored by the fix's own opt-out warning.
    automigrateFixId: 'nextjs-to-nextjs-vite',
  },
  {
    url: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#test-runner-support-removed',
    deprecations: ['@storybook/test-runner'],
    // Some published releases still declare a Storybook 11 peer range, so peer checks cannot see this.
    removalVersion: '11.0.0',
    removal: {
      blockerId: 'testRunner',
      title: 'Test runner: support removed',
      message: dedent`
        @storybook/test-runner is incompatible with Storybook 11+.

        You have two options to proceed:
        1. Replace it with the Vitest addon (@storybook/addon-vitest):
           https://storybook.js.org/docs/writing-tests/integrations/vitest-addon/migration-guide
        2. Keep using Storybook 10 with the test runner
      `,
    },
  },
  {
    url: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#create-react-app-support-removed',
    deprecations: ['@storybook/preset-create-react-app'],
    removalVersion: '11.0.0',
    removal: {
      blockerId: 'createReactApp',
      title: 'Create React App: support removed',
      message: dedent`
        Storybook 11+ does not automatically inherit Create React App's configurations.

        Migrate your project to, e.g., Vite (\`@storybook/react-vite\`) to keep using Storybook.

        Alternatively, rerun init with explicit project type and builder flags to set Storybook
        up with webpack5 or vite instead:
        npx storybook@latest init --type react --builder vite
      `,
    },
  },
];

const hasReached = (storybookVersion: string | undefined, version: string): boolean => {
  const coerced = semver.coerce(storybookVersion ?? '');
  return !!coerced && semver.gte(coerced, version);
};

export interface AppliedDeprecation {
  entry: DeprecatedPackageEntry;
  /** The entry's deprecated packages the project has installed. */
  installed: string[];
}

const installedPackagesOf = (
  entry: DeprecatedPackageEntry,
  installedDependencies: Record<string, string>
) => entry.deprecations.filter((pkg) => !!installedDependencies[pkg]);

/**
 * The deprecations that apply to a Storybook version and are present in a project's dependencies.
 * Packages already removed in that version are reported by `getAppliedRemovals` instead.
 */
export const getAppliedDeprecations = ({
  storybookVersion,
  installedDependencies,
}: {
  storybookVersion: string | undefined;
  installedDependencies: Record<string, string>;
}): AppliedDeprecation[] => {
  const removedEntries = new Set<DeprecatedPackageEntry>(getRemovedEntries(storybookVersion));
  return deprecatedPackages
    .filter(
      (entry) =>
        entry.minVersion !== undefined &&
        hasReached(storybookVersion, entry.minVersion) &&
        !removedEntries.has(entry)
    )
    .map((entry) => ({ entry, installed: installedPackagesOf(entry, installedDependencies) }))
    .filter(({ installed }) => installed.length > 0);
};

export type RemovedEntry = DeprecatedPackageEntry & {
  removalVersion: string;
  removal: RemovalNotice;
};

export const getRemovedEntries = (storybookVersion: string | undefined): RemovedEntry[] =>
  deprecatedPackages.filter(
    (entry): entry is RemovedEntry =>
      !!entry.removal &&
      entry.removalVersion !== undefined &&
      hasReached(storybookVersion, entry.removalVersion)
  );

export interface AppliedRemoval {
  entry: RemovedEntry;
  installed: string[];
}

/** The removed entries with packages present in a project's dependencies. */
export const getAppliedRemovals = ({
  storybookVersion,
  installedDependencies,
}: {
  storybookVersion: string | undefined;
  installedDependencies: Record<string, string>;
}): AppliedRemoval[] =>
  getRemovedEntries(storybookVersion)
    .map((entry) => ({ entry, installed: installedPackagesOf(entry, installedDependencies) }))
    .filter(({ installed }) => installed.length > 0);

/** The doctor's and dev startup warning for removed packages, each with its way forward. */
export const getRemovedPackagesMessage = (appliedRemovals: AppliedRemoval[]): string =>
  appliedRemovals
    .map(({ entry, installed }) =>
      [
        `${entry.removal.title}: ${installed.join(', ')}`,
        '',
        entry.removal.message,
        '',
        `See ${entry.url}`,
      ].join('\n')
    )
    .join('\n\n');

const describeDeprecatedPackage = (pkg: string, entry: DeprecatedPackageEntry): string => {
  const removal = entry.removalVersion
    ? ` and will be removed in Storybook ${semver.major(semver.coerce(entry.removalVersion) ?? entry.removalVersion)}`
    : '';
  const migration = entry.automigrateFixId
    ? `\n  Migrate off it by running \`npx storybook automigrate ${entry.automigrateFixId}\`.`
    : '';
  return `- ${pkg} is deprecated${removal}.${migration}`;
};

/** The doctor's deprecation warning for applied deprecations, each with its migration path. */
export const getDeprecatedPackagesMessage = (appliedDeprecations: AppliedDeprecation[]): string =>
  appliedDeprecations
    .map(({ entry, installed }) =>
      [
        `Found deprecated packages since Storybook ${entry.minVersion}:`,
        '',
        ...installed.map((pkg) => describeDeprecatedPackage(pkg, entry)),
        '',
        `See ${entry.url}`,
      ].join('\n')
    )
    .join('\n\n');
