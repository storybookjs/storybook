import { ADDON_ID } from './constants.ts';

export const readStored = <T>(key: string): T | undefined => {
  try {
    return JSON.parse(localStorage.getItem(`${ADDON_ID}/${key}`) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
};

export const writeStored = (key: string, value: unknown) => {
  try {
    localStorage.setItem(`${ADDON_ID}/${key}`, JSON.stringify(value));
  } catch {
    // Storage is full or blocked, so the value lasts until the page reloads.
  }
};
