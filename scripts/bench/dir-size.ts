import { readdir, stat } from 'node:fs/promises';

import { join } from 'pathe';

// Counts a hard-linked file once, such as the binary esbuild's postinstall links into `esbuild/bin`.
export async function getDirSize(dirPath: string) {
  const entries = await readdir(dirPath, { recursive: true, withFileTypes: true });
  const stats = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) => stat(join(entry.parentPath, entry.name), { bigint: true }))
  );
  const files = new Map(stats.map(({ dev, ino, size }) => [`${dev}:${ino}`, Number(size)]));
  return [...files.values()].reduce((total, size) => total + size, 0);
}
