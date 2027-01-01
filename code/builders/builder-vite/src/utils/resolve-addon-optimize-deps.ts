import { readFileSync, realpathSync, statSync } from 'node:fs';

import { dirname, isAbsolute, join } from 'pathe';

import { isDynamicPattern } from 'tinyglobby';

interface PackageManifest {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

function readManifest(directory: string): PackageManifest | undefined {
  try {
    return JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  } catch {
    return undefined;
  }
}

// Match Vite's node_modules lookup for the package part of a nested optimizer include.
function findPackageDirectory(name: string, from: string): string | undefined {
  for (let directory = from; ; directory = dirname(directory)) {
    const candidate = join(directory, 'node_modules', name);
    if (readManifest(candidate)) {
      try {
        return realpathSync(candidate);
      } catch {
        return undefined;
      }
    }
    if (dirname(directory) === directory) {
      return undefined;
    }
  }
}

function findPresetPackage(name: string, preset: string): string | undefined {
  if (!isAbsolute(preset)) {
    return undefined;
  }
  try {
    const start = statSync(preset).isDirectory() ? preset : dirname(preset);
    for (let directory = start; ; directory = dirname(directory)) {
      const manifest = readManifest(directory);
      if (manifest?.name) {
        return manifest.name === name ? realpathSync(directory) : undefined;
      }
      if (dirname(directory) === directory) {
        return undefined;
      }
    }
  } catch {
    return undefined;
  }
}

/**
 * A config package can expose an addon by absolute path without the addon being a direct project
 * dependency. For missing self-references, use Vite's nested include syntax through that direct
 * config dependency. Never select a different installation or re-key an already resolvable entry.
 */
export function resolveAddonOptimizeDeps(
  entries: string[],
  projectRoot: string,
  presetPaths: string[],
  aliases: (string | RegExp)[] = []
): string[] {
  const manifest = readManifest(projectRoot);
  const dependencies = Object.keys({
    ...manifest?.dependencies,
    ...manifest?.devDependencies,
    ...manifest?.optionalDependencies,
  });

  return entries.map((entry) => {
    const head = entry.split('>', 1)[0].trim();
    const match = /^(?<name>(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*)(?:\/[^>]+)?$/.exec(head);
    const name = match?.groups?.name;
    if (
      !name ||
      isDynamicPattern(entry) ||
      aliases.some((alias) =>
        typeof alias === 'string'
          ? head === alias || head.startsWith(`${alias}/`)
          : new RegExp(alias).test(head)
      ) ||
      findPackageDirectory(name, projectRoot)
    ) {
      return entry;
    }

    const origins = new Set(
      presetPaths
        .map((preset) => findPresetPackage(name, preset))
        .filter((path): path is string => path !== undefined)
    );
    if (origins.size !== 1) {
      return entry;
    }
    const [origin] = origins;

    for (const dependency of dependencies) {
      const directory = findPackageDirectory(dependency, projectRoot);
      const parent = directory ? readManifest(directory) : undefined;
      const declaresAddon =
        parent?.dependencies?.[name] !== undefined ||
        parent?.devDependencies?.[name] !== undefined ||
        parent?.optionalDependencies?.[name] !== undefined;
      if (directory && declaresAddon && findPackageDirectory(name, directory) === origin) {
        return `${dependency} > ${entry}`;
      }
    }
    return entry;
  });
}
