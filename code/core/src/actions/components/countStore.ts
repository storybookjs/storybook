import { useSyncExternalStore } from 'react';

// TODO(Storybook 12): Workaround. Delete this store once the manager adopts a UniversalStore or
// OSA based alternative for addon-local state.
// Context: https://github.com/storybookjs/storybook/pull/37391
/**
 * The number of actions logged for the current story, shown in the tab title. It lives outside the
 * component so that it survives the addon panel being hidden and shown, and outside the shared addon
 * state so that an action does not re-render the whole manager.
 */
export const createCountStore = () => {
  let count = 0;
  const listeners = new Set<() => void>();

  return {
    getState: () => count,
    setState: (next: number) => {
      if (next === count) {
        return;
      }
      count = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

export type CountStore = ReturnType<typeof createCountStore>;

const stores = new WeakMap<object, CountStore>();

// One count per manager API: the page has one, and so has every preview instance scope.
export const getCountStore = (api: object): CountStore => {
  let store = stores.get(api);
  if (!store) {
    store = createCountStore();
    stores.set(api, store);
  }
  return store;
};

export const useActionCount = (store: CountStore) =>
  useSyncExternalStore(store.subscribe, store.getState, store.getState);
