import picocolors from 'picocolors';
import * as verkit from 'verkit';

import type { JsPackageManager } from '../js-package-manager/JsPackageManager.ts';
import type { InstallationMetadata } from '../js-package-manager/types.ts';
import { frameworkPackages, rendererPackages } from '../utils/framework.ts';
import storybookCorePackages from '../versions.ts';
import {
  type AnalysedPackage,
  getIncompatibleStorybookPackages,
} from './getIncompatibleStorybookPackages.ts';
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

export type PackageIssueReason = (
  | { kind: 'incompatible'; packageVersion?: string; requires: string; storybookVersion: string }
  | { kind: 'mismatch'; version: string; storybookVersion: string; critical: boolean }
  | { kind: 'duplicated'; versions: string[]; critical: boolean }
) & {
  // Set when a reason applies to only some of the projects.
  projects?: string[];
};

export interface PackageIssue {
  name: string;
  homepage?: string;
  reasons: PackageIssueReason[];
}

export interface PackageIssuesReport {
  issues: PackageIssue[];
  dedupeCommand: string;
  infoCommand: string;
}

export const getMismatchingVersions = (
  installationMetadata: InstallationMetadata,
  storybookVersion: string
) =>
  Object.entries(installationMetadata.dependencies).flatMap(([name, packages]) => {
    const versions = packages
      .map(({ version }) => version)
      .filter((version) => verkit.isValid(version));
    const isMismatch =
      Object.hasOwn(storybookCorePackages, name) &&
      versions.length > 0 &&
      // 0.x versions belong to the separate early line of packages such as @storybook/mcp.
      verkit.getMajor(versions[0]) > 0 &&
      !versions.some((version) => verkit.isEqual(version, storybookVersion));
    return isMismatch
      ? [
          {
            name,
            version: versions[0],
            critical: verkit.getMajor(versions[0]) !== verkit.getMajor(storybookVersion),
          },
        ]
      : [];
  });

export const getDuplicatedDependencies = (installationMetadata: InstallationMetadata) =>
  Object.entries(installationMetadata.duplicatedDependencies)
    .filter(([name]) => !allowList.includes(name))
    .map(([name, versions]) => ({
      name,
      versions,
      critical:
        disallowList.includes(name) &&
        !!hasMultipleVersions(versions.filter((version) => verkit.isValid(version))),
    }));

const isCritical = (reason: PackageIssueReason) =>
  (reason.kind === 'mismatch' || reason.kind === 'duplicated') && reason.critical;

const rank = ({ reasons }: PackageIssue) =>
  reasons.some(isCritical) ? 0 : reasons.some(({ kind }) => kind === 'incompatible') ? 1 : 2;

const byRank = (a: PackageIssue, b: PackageIssue) => rank(a) - rank(b);

export const collectPackageIssues = ({
  storybookVersion,
  installedStorybookVersion = storybookVersion,
  incompatible,
  mismatching = [],
  duplicated = [],
}: {
  storybookVersion: string;
  /** The `storybook` version mismatches were compared against. */
  installedStorybookVersion?: string;
  incompatible: AnalysedPackage[];
  mismatching?: ReturnType<typeof getMismatchingVersions>;
  duplicated?: ReturnType<typeof getDuplicatedDependencies>;
}): PackageIssue[] => {
  const issues = new Map<string, PackageIssue>();
  const add = (name: string, reason: PackageIssueReason, homepage?: string) => {
    const issue = issues.get(name) ?? { name, reasons: [] };
    issue.reasons.push(reason);
    issue.homepage ??= homepage;
    issues.set(name, issue);
  };

  incompatible.forEach(({ packageName, packageVersion, packageStorybookVersion, homepage }) => {
    if (packageStorybookVersion != null) {
      add(
        packageName,
        {
          kind: 'incompatible',
          packageVersion,
          requires: packageStorybookVersion,
          storybookVersion,
        },
        homepage
      );
    }
  });
  mismatching.forEach(({ name, version, critical }) =>
    add(name, { kind: 'mismatch', version, storybookVersion: installedStorybookVersion, critical })
  );
  duplicated.forEach(({ name, versions, critical }) =>
    add(name, { kind: 'duplicated', versions, critical })
  );

  return [...issues.values()].sort(byRank);
};

export const getPackageIssues = async ({
  packageManager,
  storybookVersion,
}: {
  packageManager: JsPackageManager;
  storybookVersion: string;
}): Promise<PackageIssuesReport | undefined> => {
  const [installationMetadata, incompatible] = await Promise.all([
    packageManager.findInstallations(['@storybook/*', 'storybook']),
    getIncompatibleStorybookPackages({ currentStorybookVersion: storybookVersion, packageManager }),
  ]);
  const installedStorybook =
    installationMetadata?.dependencies.storybook
      ?.map(({ version }) => version)
      .filter((version) => verkit.isValid(version)) ?? [];
  // A dry run of `upgrade` passes the version it would upgrade to, which isn't installed.
  const reference =
    installedStorybook.find((version) => verkit.isEqual(version, storybookVersion)) ??
    installedStorybook[0] ??
    storybookVersion;

  const issues = collectPackageIssues({
    storybookVersion,
    installedStorybookVersion: reference,
    incompatible,
    mismatching: installationMetadata
      ? getMismatchingVersions(installationMetadata, reference)
      : [],
    duplicated: installationMetadata ? getDuplicatedDependencies(installationMetadata) : [],
  });

  return issues.length > 0
    ? {
        issues,
        dedupeCommand: installationMetadata?.dedupeCommand ?? '',
        infoCommand: installationMetadata?.infoCommand ?? '',
      }
    : undefined;
};

// Discovery order of duplicated versions differs between projects, so it is not part of the key.
const reasonKey = ({ projects: _projects, ...reason }: PackageIssueReason) =>
  JSON.stringify(
    reason.kind === 'duplicated' ? { ...reason, versions: [...reason.versions].sort() } : reason
  );

export const mergePackageIssues = (
  reports: { project: string; report: PackageIssuesReport }[]
): PackageIssuesReport => {
  const issues = new Map<
    string,
    {
      issue: PackageIssue;
      reasons: Map<string, { reason: PackageIssueReason; projects: string[] }>;
    }
  >();

  reports.forEach(({ project, report }) =>
    report.issues.forEach((issue) => {
      const entry = issues.get(issue.name) ?? {
        issue: { name: issue.name, homepage: issue.homepage, reasons: [] },
        reasons: new Map(),
      };
      issue.reasons.forEach((reason) => {
        const key = reasonKey(reason);
        const merged = entry.reasons.get(key) ?? { reason, projects: [] };
        merged.projects.push(project);
        entry.reasons.set(key, merged);
      });
      issues.set(issue.name, entry);
    })
  );

  return {
    issues: [...issues.values()]
      .map(({ issue, reasons }) => ({
        ...issue,
        reasons: [...reasons.values()].map(({ reason, projects }) =>
          projects.length < reports.length ? { ...reason, projects } : reason
        ),
      }))
      .sort(byRank),
    dedupeCommand: reports.find(({ report }) => report.dedupeCommand)?.report.dedupeCommand ?? '',
    infoCommand: reports.find(({ report }) => report.infoCommand)?.report.infoCommand ?? '',
  };
};

const formatReason = (reason: PackageIssueReason) => {
  const text = (() => {
    switch (reason.kind) {
      case 'incompatible':
        return `${reason.packageVersion ? `${reason.packageVersion} ` : ''}requires Storybook ${reason.requires}, which excludes ${reason.storybookVersion}`;
      case 'mismatch':
        return `${reason.version} is installed, but storybook is ${reason.storybookVersion}`;
      case 'duplicated': {
        const effect = reason.critical
          ? picocolors.red('this WILL cause unexpected behavior')
          : 'this might cause unexpected behavior';
        return `installed in ${reason.versions.length} versions: ${reason.versions.join(', ')} (${effect})`;
      }
    }
  })();
  return reason.projects ? `${text} (in ${reason.projects.join(', ')})` : text;
};

export const formatPackageIssues = ({
  issues,
  dedupeCommand,
  infoCommand,
}: Pick<PackageIssuesReport, 'issues'> &
  Partial<Pick<PackageIssuesReport, 'dedupeCommand' | 'infoCommand'>>) => {
  const reasons = issues.flatMap((issue) => issue.reasons);
  const has = (predicate: (reason: PackageIssueReason) => boolean) => reasons.some(predicate);
  const spansMajors = (reason: PackageIssueReason) =>
    reason.kind === 'duplicated' &&
    !!hasMultipleVersions(reason.versions.filter((version) => verkit.isValid(version)));
  const mismatchVersions = [
    ...new Set(
      reasons.flatMap((reason) => (reason.kind === 'mismatch' ? [reason.storybookVersion] : []))
    ),
  ];
  const upgradeVersion = mismatchVersions.length === 1 ? mismatchVersions[0] : '<version>';

  const list = issues.map(({ name, homepage, reasons: issueReasons }) => {
    const title = issueReasons.some(isCritical)
      ? picocolors.bold(picocolors.red(name))
      : picocolors.yellow(name);
    const lines = issueReasons.map((reason) => `  - ${formatReason(reason)}`);
    const link = homepage && issueReasons.some(({ kind }) => kind === 'incompatible');
    return [title, ...lines, ...(link ? [`  Homepage: ${homepage}`] : [])].join('\n');
  });

  const advice = [
    has(({ kind }) => kind === 'mismatch') &&
      `Set each Storybook package to the version of storybook in your package.json, or run ${picocolors.cyan(`npx storybook@${upgradeVersion} upgrade`)}.`,
    has(spansMajors) &&
      `Two major versions of a package can't be deduplicated. Find what requires the older one${infoCommand ? ` with ${picocolors.cyan(`${infoCommand} <package-name>`)}` : ''} and update it.`,
    has((reason) => reason.kind === 'duplicated' && !spansMajors(reason)) &&
      `Deduplicate the packages installed in several versions${dedupeCommand ? ` by running ${picocolors.cyan(dedupeCommand)}, or` : ''} by regenerating your lockfile.${infoCommand ? ` ${picocolors.cyan(`${infoCommand} <package-name>`)} shows why a package is installed.` : ''}`,
    has(({ kind }) => kind === 'incompatible') &&
      'Update the incompatible packages, or ask their maintainers about compatibility: https://github.com/storybookjs/storybook/issues/36283',
  ].filter((line): line is string => !!line);

  return [
    'These packages need attention:',
    list.join('\n\n'),
    advice.map((line) => `- ${line}`).join('\n'),
  ].join('\n\n');
};
