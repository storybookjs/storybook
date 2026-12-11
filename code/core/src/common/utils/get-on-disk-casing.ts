import { existsSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * Returns `to` with each segment below `from` spelled the way it is stored on disk.
 *
 * On case-insensitive file systems a path with the wrong casing still resolves, but file watchers
 * report the on-disk spelling, so HMR doesn't match the two. `realpath` is not used because it also
 * resolves symlinks. The input is returned unchanged if the path can't be read. The result is
 * absolute when a segment is checked, even if `from` is relative.
 */
export const getOnDiskCasing = (from: string, to: string): string => {
  try {
    const path = relative(from, to);
    if (isAbsolute(path)) {
      return to;
    }
    let current = resolve(from);
    for (const segment of path.split(sep).filter(Boolean)) {
      if (segment === '..') {
        current = dirname(current);
        continue;
      }
      const names = readdirSync(current);
      let name = segment;
      if (!names.includes(segment) && existsSync(join(current, segment))) {
        name = names.find((n) => n.toLowerCase() === segment.toLowerCase()) ?? segment;
      }
      current = join(current, name);
    }
    return current;
  } catch {
    return to;
  }
};
