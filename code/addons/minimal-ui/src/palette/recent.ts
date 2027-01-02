import { useEffect } from 'react';

import { readStored, writeStored } from '../storage.ts';

const STORAGE_KEY = 'recent';
const MAX_RECENT = 5;

/** The keys of the entries that were opened last, the newest first. */
export const readRecent = (): string[] => readStored<string[]>(STORAGE_KEY) ?? [];

export const useRecordRecent = (key: string | undefined) => {
  useEffect(() => {
    if (key) {
      const others = readRecent().filter((recentKey) => recentKey !== key);
      writeStored(STORAGE_KEY, [key, ...others].slice(0, MAX_RECENT));
    }
  }, [key]);
};
