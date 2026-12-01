import {
  frameworkPackages,
  rendererPackages,
  versions as storybookCorePackages,
} from 'storybook/internal/common';
import type { InstallationMetadata } from 'storybook/internal/common';

import picocolors from 'picocolors';
import semver from 'semver';

import type { AnalysedPackage } from './getIncompatibleStorybookPackages.ts';
import { hasMultipleVersions } from './hasMultipleVersions.ts';

// These packages are aliased by Storybook, so it doesn't matter if they're duplicated
const allowList = [
  '@storybook/csf',
  // see this file for more info: code/lib/preview/src/globals/types.ts
  '@storybook/addons',
  '@storybook/channel-postmessage',
  '@storybook/channel-websocket',
  '@storybook/client-api',
  '@storybook/core-client',
  '@storybook/preview-web',
  '@storybook/store',

  // see this file for more info: code/ui/manager/src/globals/types.ts
  '@storybook/components',
  '@storybook/router',
  '@storybook/theming',
  '@storybook/api',
  '@storybook/manager-api',
];

// These packages definitely will cause issues if they're duplicated
const disallowList = [
  ...Object.keys(rendererPackages),
  ...Object.keys(frameworkPackages),
  'storybook',
  '@storybook/instrumenter',
  '@storybook/core-server',
  '@storybook/manager',
  '@storybook/preview',
];

export type PackageIssueReason =
  | {
      kind: 'incompatible';
      packageVersion?: string;
      packageStorybookVersion?: string;
      homepage?: string;
    }
  | { kind: 'mismatch'; version: string }
  | { kind: 'duplicated'; versions: string[]; critical: boolean };

export interface PackageIssue {
  name: string;
  reasons: PackageIssueReason[];
}

/** Storybook packages whose installed version differs from the Storybook version. */
export const getMismatchingVersions = (
  installationMetadata: InstallationMetadata,
  storybookVersion: string
) =>
  Object.entries(installationMetadata.dependencies).flatMap(([name, packages]) => {
    const version = packages[0]?.version;
    const isMismatch =
      Object.hasOwn(storybookCorePackages, name) &&
      !!semver.valid(version) &&
      // 0.x versions belong to the separate early line of packages such as @storybook/mcp.
      semver.major(version) > 0 &&
      !semver.eq(version, storybookVersion);
    return isMismatch ? [{ name, version }] : [];
  });

export const getDuplicatedDependencies = (installationMetadata: InstallationMetadata) =>
  Object.entries(installationMetadata.duplicatedDependencies)
    .filter(([name]) => !allowList.includes(name))
    .map(([name, versions]) => ({
      name,
      versions,
      critical:
        disallowList.includes(name) &&
        !!hasMultipleVersions(versions.filter((version) => semver.valid(version))),
    }));

const isCritical = (reason: PackageIssueReason) =>
  reason.kind === 'mismatch' || (reason.kind === 'duplicated' && reason.critical);

const rank = ({ reasons }: PackageIssue) =>
  reasons.some(isCritical) ? 0 : reasons.some(({ kind }) => kind === 'incompatible') ? 1 : 2;

/** Merges every reason a package is flagged for into one entry per package. */
export const collectPackageIssues = ({
  incompatible,
  mismatching,
  duplicated,
}: {
  incompatible: AnalysedPackage[];
  mismatching: ReturnType<typeof getMismatchingVersions>;
  duplicated: ReturnType<typeof getDuplicatedDependencies>;
}): PackageIssue[] => {
  const issues = new Map<string, PackageIssueReason[]>();
  const add = (name: string, reason: PackageIssueReason) =>
    issues.set(name, [...(issues.get(name) ?? []), reason]);

  incompatible
    .filter(({ hasIncompatibleDependencies }) => hasIncompatibleDependencies)
    .forEach(({ packageName, packageVersion, packageStorybookVersion, homepage }) =>
      add(packageName, { kind: 'incompatible', packageVersion, packageStorybookVersion, homepage })
    );
  mismatching.forEach(({ name, version }) => add(name, { kind: 'mismatch', version }));
  duplicated.forEach(({ name, versions, critical }) =>
    add(name, { kind: 'duplicated', versions, critical })
  );

  return [...issues.entries()]
    .map(([name, reasons]) => ({ name, reasons }))
    .sort((a, b) => rank(a) - rank(b));
};

const formatReason = (reason: PackageIssueReason, storybookVersion: string) => {
  switch (reason.kind) {
    case 'incompatible': {
      const requires = reason.packageStorybookVersion
        ? `depends on ${reason.packageStorybookVersion}`
        : 'is incompatible';
      const version = reason.packageVersion ? `${reason.packageVersion} ` : '';
      const repo = reason.homepage ? `\n    Repo: ${reason.homepage}` : '';
      return `${version}${requires}, not Storybook ${storybookVersion}${repo}`;
    }
    case 'mismatch':
      return `${reason.version} is installed, but Storybook is ${storybookVersion}`;
    case 'duplicated': {
      const effect = reason.critical
        ? picocolors.red('this WILL cause unexpected behavior')
        : 'this might cause unexpected behavior';
      return `installed in ${reason.versions.length} versions: ${reason.versions.join(', ')} (${effect})`;
    }
  }
};

export const formatPackageIssues = (
  issues: PackageIssue[],
  {
    storybookVersion,
    dedupeCommand,
    infoCommand,
  }: { storybookVersion: string; dedupeCommand: string; infoCommand: string }
) => {
  const has = (kind: PackageIssueReason['kind']) =>
    issues.some(({ reasons }) => reasons.some((reason) => reason.kind === kind));

  const list = issues.map(({ name, reasons }) => {
    const title = reasons.some(isCritical)
      ? picocolors.bold(picocolors.red(name))
      : picocolors.yellow(name);
    const lines = reasons.map((reason) => `  - ${formatReason(reason, storybookVersion)}`);
    return [title, ...lines].join('\n');
  });

  const advice = [
    has('mismatch') &&
      `Run ${picocolors.cyan('npx storybook@latest upgrade')} to align your Storybook packages, or set them to ${storybookVersion} in your package.json.`,
    has('duplicated') &&
      `Deduplicate them by running ${picocolors.cyan(dedupeCommand)}, or by regenerating your lockfile.`,
    has('incompatible') &&
      'Update the incompatible packages, or ask their maintainers about compatibility: https://github.com/storybookjs/storybook/issues/36283',
    has('duplicated') &&
      `Find out why a package is installed by running ${picocolors.cyan(`${infoCommand} <package-name>`)}.`,
  ].filter((line): line is string => !!line);

  return [
    `You are using Storybook ${picocolors.bold(storybookVersion)}. These packages need attention:`,
    list.join('\n\n'),
    advice.map((line) => `- ${line}`).join('\n'),
  ].join('\n\n');
};
