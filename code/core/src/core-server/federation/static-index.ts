import { readFile } from 'node:fs/promises';

import { resolve } from 'pathe';

function validEntry(entry: unknown) {
  return (
    entry &&
    typeof entry === 'object' &&
    'id' in entry &&
    typeof entry.id === 'string' &&
    'title' in entry &&
    typeof entry.title === 'string' &&
    'name' in entry &&
    typeof entry.name === 'string' &&
    (!('tags' in entry) || Array.isArray(entry.tags))
  );
}

/** Composition upgrades v3 and v4 indexes in the manager. Keep the original payload intact. */
export async function readStaticIndex(staticDir: string) {
  let file: 'index.json' | 'stories.json' = 'index.json';
  try {
    const text = await readFile(resolve(staticDir, file), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      file = 'stories.json';
      return readFile(resolve(staticDir, file), 'utf8');
    });
    const index = JSON.parse(text);
    if (![3, 4, 5].includes(index?.v)) {
      return {
        error:
          typeof index?.v === 'number'
            ? `Unsupported story index version v${index.v}. Expected v3, v4 or v5.`
            : 'Missing story index version.',
      };
    }
    const entries = index.v === 3 ? index.stories : index.entries;
    if (
      !entries ||
      typeof entries !== 'object' ||
      Array.isArray(entries) ||
      !Object.values(entries).every(validEntry)
    ) {
      return { error: 'Invalid story index entries.' };
    }
    return { file };
  } catch (error) {
    return {
      error:
        error instanceof SyntaxError
          ? `Invalid JSON in ${file}.`
          : 'Could not read index.json or stories.json.',
    };
  }
}
