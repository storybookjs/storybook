import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

// Read the linked package even when its exports hide package.json or it has no built entry.
function workspaceVersion(root: string, name: string): string | undefined {
  const require = createRequire(join(root, 'package.json'));
  for (const directory of require.resolve.paths(name) ?? []) {
    const path = join(directory, name, 'package.json');
    if (existsSync(path)) {
      const pkg = JSON.parse(readFileSync(path, 'utf8'));
      return pkg.name === name ? pkg.version : undefined;
    }
  }
}

/** Resolve in the declaring project. A replacement must never supply its own expected version. */
export async function federationRange(
  root: string,
  name: string,
  declared: string,
  installed?: string
) {
  let range = declared;
  if (range.startsWith('catalog:')) {
    const { getPnpmCatalogRange } = await import('storybook/internal/common');
    const pin = getPnpmCatalogRange(root, name, range.slice('catalog:'.length).trim());
    if (!pin) return undefined;
    range = pin;
  }
  if (range.startsWith('workspace:')) {
    range = range.slice('workspace:'.length).trim();
    if (['*', '^', '~'].includes(range)) {
      const version = installed ?? workspaceVersion(root, name);
      return version && (range === '*' ? version : range + version);
    }
    // Relative workspace paths and aliases do not describe a version range.
    if (!range || range.includes('@') || range.includes('/')) return undefined;
  }
  return range.includes(':') ? undefined : range;
}
