import { JsPackageManager, versions } from 'storybook/internal/common';

// eslint-disable-next-line depend/ban-dependencies
import { globbySync } from 'globby';
import { dirname, relative } from 'pathe';
import { gtr, validRange } from 'semver';

export interface OutdatedWorkspacePackage {
  packageJsonPath: string;
  outdatedRanges: [packageName: string, range: string][];
}

const findWorkspaceRoot = (packageJsonPaths: string[]) => {
  for (const packageJsonPath of packageJsonPaths) {
    const { workspaces } = JsPackageManager.getPackageJson(packageJsonPath);
    const patterns = Array.isArray(workspaces) ? workspaces : workspaces?.packages;
    if (patterns?.length) {
      return { root: dirname(packageJsonPath), patterns };
    }
  }
  return undefined;
};

export const getOutdatedWorkspacePackages = ({
  packageJsonPaths,
  storybookVersion,
}: {
  packageJsonPaths: string[];
  storybookVersion: string;
}): OutdatedWorkspacePackage[] => {
  const workspaceRoot = findWorkspaceRoot(packageJsonPaths);
  if (!workspaceRoot) {
    return [];
  }

  const memberPackageJsonPaths = globbySync(
    workspaceRoot.patterns.map((pattern) => `${pattern}/package.json`),
    { cwd: workspaceRoot.root, absolute: true, ignore: ['**/node_modules/**'] }
  ).sort();

  return memberPackageJsonPaths.flatMap((packageJsonPath) => {
    const { dependencies, devDependencies } = JsPackageManager.getPackageJson(packageJsonPath);
    const outdatedRanges = Object.entries({ ...dependencies, ...devDependencies })
      .filter((entry): entry is [string, string] => {
        const [packageName, range] = entry;
        return (
          packageName in versions &&
          !!range &&
          !!validRange(range) &&
          gtr(storybookVersion, range, { includePrerelease: true })
        );
      })
      .sort(([a], [b]) => a.localeCompare(b));

    return outdatedRanges.length > 0
      ? [{ packageJsonPath: relative(workspaceRoot.root, packageJsonPath), outdatedRanges }]
      : [];
  });
};

export const getOutdatedWorkspacePackagesSummary = (
  outdatedPackages: OutdatedWorkspacePackage[],
  storybookVersion: string
) =>
  [
    `These workspaces of your monorepo still declare Storybook packages that exclude ${storybookVersion}:`,
    '',
    ...outdatedPackages.map(
      ({ packageJsonPath, outdatedRanges }) =>
        `- ${packageJsonPath}: ${outdatedRanges.map(([name, range]) => `${name} ${range}`).join(', ')}`
    ),
    '',
    `They install a second Storybook next to ${storybookVersion}, and Storybook packages can load the wrong one, which stops Storybook from starting.`,
    `Update these entries to ^${storybookVersion}, or upgrade the Storybook they belong to with \`storybook upgrade --config-dir <its config directory>\`.`,
    'Then install and deduplicate your dependencies (for example `npm install`, then `npm dedupe`), as an install alone can keep the old version in your lockfile.',
  ].join('\n');
