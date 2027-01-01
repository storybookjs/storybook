import { readdirSync, statSync } from 'node:fs';

import { logger } from 'storybook/internal/node-logger';

import { getComponentIdFromEntry } from '../../../../common/utils/component-id.ts';
import type { DocgenPayload, DocgenProvider, DocgenResult } from './types.ts';

// A file system can date a change up to a second before the clock of this process.
const TIMESTAMP_GRANULARITY_MS = 1000;

interface FileStamp {
  key: string;
  changedAt: number;
}

interface CachedDocgen {
  entry: string;
  result: DocgenResult;
  stamps: ReadonlyMap<string, string>;
}

// Keeps the full payloads of `provider`, so that a component which did not change needs no docgen
// worker. Every call compares the files a payload was read from with the disk.
export function createDocgenCache(provider: DocgenProvider): DocgenProvider {
  const cache = new Map<string, CachedDocgen>();

  return async (inputs) => {
    const isFresh = createFreshnessCheck();
    const results = inputs.map(({ entry, detail }) => {
      // A basic payload is cheap to read and goes to every browser tab, so it stays basic.
      const cached = detail === 'basic' ? undefined : cache.get(getComponentIdFromEntry(entry));
      return cached?.entry === JSON.stringify(entry) && isFresh(cached.stamps)
        ? cached.result
        : undefined;
    });
    const missing = inputs.filter((_, index) => !results[index]);
    if (missing.length === 0) {
      return results as DocgenResult[];
    }

    const startedAt = Date.now();
    const extracted = await provider(missing);

    const stampsOf = createStampsReader(startedAt - TIMESTAMP_GRANULARITY_MS);
    missing.forEach(({ entry, detail }, index) => {
      if (detail === 'basic') {
        return;
      }
      const result = extracted[index];
      const stamps = isComplete(result) ? stampsOf(result.dependencies?.files) : undefined;
      const id = getComponentIdFromEntry(entry);
      if (stamps) {
        cache.set(id, { entry: JSON.stringify(entry), result, stamps });
      } else {
        cache.delete(id);
      }
    });

    const extractedResults = extracted.values();
    return results.map((result) => result ?? extractedResults.next().value!);
  };
}

// An error can have a cause that is no dependency, so it is extracted again.
const isComplete = (result: DocgenResult): boolean => {
  const payload: DocgenPayload | undefined =
    result.status === 'fulfilled' ? result.value : undefined;
  return (
    payload !== undefined &&
    !payload.error &&
    !Object.values(payload.subcomponents ?? {}).some((subcomponent) => subcomponent.error)
  );
};

const createStampReader = () => {
  const stamps = new Map<string, FileStamp | undefined>();
  return (file: string): FileStamp | undefined => {
    if (!stamps.has(file)) {
      stamps.set(file, readStamp(file));
    }
    return stamps.get(file);
  };
};

// The components that one call extracted share their stamps, which are then compared once.
const createFreshnessCheck = () => {
  const stampOf = createStampReader();
  const checked = new Map<CachedDocgen['stamps'], boolean>();
  return (stamps: CachedDocgen['stamps']): boolean => {
    const known = checked.get(stamps);
    if (known !== undefined) {
      return known;
    }
    const fresh = Array.from(stamps).every(([file, key]) => stampOf(file)?.key === key);
    checked.set(stamps, fresh);
    return fresh;
  };
};

// A folder is compared by the names in it: a save that replaces a file changes its times too.
const readStamp = (path: string): FileStamp | undefined => {
  try {
    const stats = statSync(path);
    const { mtimeMs, ctimeMs, size } = stats;
    return {
      key: stats.isDirectory()
        ? readdirSync(path).sort().join('\0')
        : `${mtimeMs}:${ctimeMs}:${size}`,
      changedAt: ctimeMs,
    };
  } catch {
    return undefined;
  }
};

// The stamps of a list of files, or `undefined` when one is missing or changed after `readAt`, so
// that the payload may hold an older text. The results of one call share their list.
const createStampsReader = (readAt: number) => {
  const stampOf = createStampReader();
  const read = (files: readonly string[]) => {
    const stamps = new Map<string, string>();
    for (const file of files) {
      const stamp = stampOf(file);
      if (!stamp || stamp.changedAt >= readAt) {
        logger.debug(`Docgen is extracted again: ${file} ${stamp ? 'just changed' : 'is missing'}`);
        return undefined;
      }
      stamps.set(file, stamp.key);
    }
    return stamps;
  };
  const byFiles = new Map<readonly string[], ReadonlyMap<string, string> | undefined>();
  return (files: readonly string[] | undefined) => {
    if (files && !byFiles.has(files)) {
      byFiles.set(files, read(files));
    }
    return files && byFiles.get(files);
  };
};
