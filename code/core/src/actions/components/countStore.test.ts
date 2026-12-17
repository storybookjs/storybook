import { describe, expect, it, vi } from 'vitest';

import { createCountStore, getCountStore } from './countStore.ts';

describe('countStore', () => {
  it('publishes a new count to its subscribers', () => {
    const countStore = createCountStore();
    const listener = vi.fn();
    const unsubscribe = countStore.subscribe(listener);

    countStore.setState(1);
    countStore.setState(2);

    expect(countStore.getState()).toBe(2);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('keeps the count for a subscriber that arrives later', () => {
    const countStore = createCountStore();
    countStore.setState(3);

    const listener = vi.fn();
    const unsubscribe = countStore.subscribe(listener);

    expect(countStore.getState()).toBe(3);
    unsubscribe();
  });

  it('stays quiet for an equal count and for an unsubscribed listener', () => {
    const countStore = createCountStore();
    const listener = vi.fn();
    const unsubscribe = countStore.subscribe(listener);

    countStore.setState(0);
    expect(listener).not.toHaveBeenCalled();

    unsubscribe();
    countStore.setState(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps one count per manager API', () => {
    const page = {};
    const frame = {};

    getCountStore(frame).setState(2);

    expect(getCountStore(frame).getState()).toBe(2);
    expect(getCountStore(page).getState()).toBe(0);
  });
});
