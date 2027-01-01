import { JsPackageManager, PackageManagerName, versions } from 'storybook/internal/common';

import { expand } from 'brace-expansion';
import { dirname, join, normalize, relative } from 'pathe';
import { globSync } from 'tinyglobby';
import { isGreaterThanRange, isValidRange } from 'verkit';

export interface OutdatedWorkspacePackage {
  packageJsonPath: string;
  /** As `name range`, with ` (peer)` for a peer dependency */
  outdatedRanges: string[];
}

const readPackageJson = (packageJsonPath: string) => {
  try {
    return JsPackageManager.getPackageJson(packageJsonPath);
  } catch {
    return undefined;
  }
};

const findWorkspaceMembers = (packageJsonPaths: string[]) => {
  for (const packageJsonPath of packageJsonPaths) {
    const workspaces = readPackageJson(packageJsonPath)?.workspaces;
    const patterns = Array.isArray(workspaces) ? workspaces : workspaces?.packages;
    if (patterns?.length) {
      const root = dirname(packageJsonPath);
      const members = globSync(
        patterns.flatMap((pattern: string) => expand(`${pattern}/package.json`)),
        {
          cwd: root,
          followSymbolicLinks: false,
          expandDirectories: false,
          ignore: ['**/node_modules/**'],
        }
      )
        .map((memberPath) => join(root, memberPath))
        .sort();
      return { root, rootPackageJsonPath: normalize(packageJsonPath), members };
    }
  }
  return undefined;
};

const DEPENDENCY_FIELDS = [
  ['dependencies', ''],
  ['devDependencies', ''],
  ['peerDependencies', ' (peer)'],
] as const;

const isOutdatedRange = (
  packageName: string,
  range: string | undefined,
  storybookVersion: string
) =>
  Object.hasOwn(versions, packageName) &&
  !!range &&
  !!isValidRange(range) &&
  // A range entirely on 0.x targets the separate early line of packages such as @storybook/mcp
  // and @storybook/addon-mcp, which is not versioned with a Storybook major.
  !isGreaterThanRange('1.0.0', range, { includePrerelease: true }) &&
  isGreaterThanRange(storybookVersion, range, { includePrerelease: true });

export const getOutdatedWorkspacePackages = ({
  packageJsonPaths,
  storybookVersion,
}: {
  packageJsonPaths: string[];
  storybookVersion: string;
}): OutdatedWorkspacePackage[] => {
  const workspace = findWorkspaceMembers(packageJsonPaths);
  const projectPackageJsonPath = packageJsonPaths[0] && normalize(packageJsonPaths[0]);
  if (
    !workspace ||
    (projectPackageJsonPath !== workspace.rootPackageJsonPath &&
      !workspace.members.includes(projectPackageJsonPath))
  ) {
    return [];
  }

  return workspace.members.flatMap((packageJsonPath) => {
    const packageJson = readPackageJson(packageJsonPath);
    const outdated = new Map<string, string>();
    for (const [field, suffix] of DEPENDENCY_FIELDS) {
      for (const [name, range] of Object.entries(packageJson?.[field] ?? {})) {
        const entry = `${name} ${range}`;
        if (!outdated.has(entry) && isOutdatedRange(name, range, storybookVersion)) {
          outdated.set(entry, `${entry}${suffix}`);
        }
      }
    }
    const outdatedRanges = [...outdated.values()].sort();

    return outdatedRanges.length > 0
      ? [{ packageJsonPath: relative(workspace.root, packageJsonPath), outdatedRanges }]
      : [];
  });
};

const getInstallAdvice = (packageManager: JsPackageManager) => {
  const command = packageManager.getCommandName();
  const hasDedupe = ![PackageManagerName.YARN1, PackageManagerName.BUN].includes(
    packageManager.type
  );
  return hasDedupe
    ? `Then run \`${command} install\`, then \`${command} dedupe\`, as an install alone can keep the old version in your lockfile.`
    : `Then run \`${command} install\`.`;
};

export const getOutdatedWorkspacePackagesSummary = (
  outdatedPackages: OutdatedWorkspacePackage[],
  storybookVersion: string,
  packageManager: JsPackageManager
) =>
  [
    `These workspaces of your monorepo still declare Storybook packages that exclude ${storybookVersion}:`,
    '',
    ...outdatedPackages.map(
      ({ packageJsonPath, outdatedRanges }) => `- ${packageJsonPath}: ${outdatedRanges.join(', ')}`
    ),
    '',
    'Storybook packages of different versions in one install can load each other at the wrong version, which can stop Storybook from starting.',
    `Update these entries to ^${storybookVersion}, or upgrade the Storybook they belong to with \`${packageManager.getRemoteRunCommand([`storybook@${storybookVersion}`, 'upgrade', '--config-dir', '<its config directory>'])}\`.`,
    getInstallAdvice(packageManager),
  ].join('\n');
