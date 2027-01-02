import { useSyncExternalStore } from 'react';

let isOpen = false;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const setPaletteOpen = (nextIsOpen: boolean) => {
  isOpen = nextIsOpen;
  listeners.forEach((listener) => listener());
};

export const usePaletteOpen = () => useSyncExternalStore(subscribe, () => isOpen);
