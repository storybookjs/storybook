// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import type { HighlightOptions } from './types.ts';
import { isOverMenu, useStore, normalizeOptions } from './utils.ts';

describe('isOverMenu', () => {
  const menuAt = (left: number, top: number, width = 80, height = 40) => {
    const menu = document.createElement('div');
    vi.spyOn(menu, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, top, width, height));
    return menu;
  };

  it.each([
    [0, 0],
    [0, 20],
    [10, 0],
    [10, 20],
  ])('includes the corners of a menu at (%i, %i)', (left, top) => {
    const menu = menuAt(left, top);

    expect(isOverMenu(menu, { x: left, y: top })).toBe(true);
    expect(isOverMenu(menu, { x: left + 80, y: top + 40 })).toBe(true);
  });

  it('compares page coordinates with the menu after scrolling in both axes', () => {
    vi.stubGlobal('scrollX', 100);
    vi.stubGlobal('scrollY', 200);
    const menu = menuAt(10, 20);

    expect(isOverMenu(menu, { x: 150, y: 240 })).toBe(true);
    expect(isOverMenu(menu, { x: 50, y: 40 })).toBe(false);
  });

  it('rejects points just outside each edge', () => {
    const menu = menuAt(10, 20);

    expect(isOverMenu(menu, { x: 9, y: 40 })).toBe(false);
    expect(isOverMenu(menu, { x: 91, y: 40 })).toBe(false);
    expect(isOverMenu(menu, { x: 50, y: 19 })).toBe(false);
    expect(isOverMenu(menu, { x: 50, y: 61 })).toBe(false);
  });

  it('ignores a hidden menu at the origin', () => {
    expect(isOverMenu(menuAt(0, 0, 0, 0), { x: 0, y: 0 })).toBe(false);
  });
});

describe('useStore', () => {
  it('should return the initial value', () => {
    const { get } = useStore(1);
    expect(get()).toBe(1);
  });

  it('should update the value', () => {
    const { get, set } = useStore(1);
    set(2);
    expect(get()).toBe(2);
  });

  it('should update the value using a function', () => {
    const { get, set } = useStore(1);
    set((value) => value + 1);
    expect(get()).toBe(2);
  });

  it('should subscribe and unsubscribe from the store', () => {
    const { set, subscribe } = useStore(1);
    const callback = vi.fn();

    const unsubscribe = subscribe(callback);
    set(2);
    expect(callback).toHaveBeenCalledWith(2);

    unsubscribe();
    set(3);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('should invoke listener teardowns', () => {
    const { set, subscribe } = useStore();
    const callback = vi.fn();
    subscribe(() => callback);
    set(1);
    expect(callback).toHaveBeenCalledTimes(0);
    set(2);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('should teardown the store', () => {
    const { get, teardown } = useStore(1);
    teardown();
    expect(get()).toBeUndefined();
  });
});

describe('normalizeOptions', () => {
  it('should apply the default outline style for a selector-only payload', () => {
    expect(normalizeOptions({ id: 'my-highlight', selectors: ['#button'] })).toEqual({
      id: 'my-highlight',
      priority: 0,
      selectors: ['#button'],
      styles: {
        outline: '2px dashed #029cfd',
      },
      menu: undefined,
    });
  });

  it('should pass through a full HighlightOptions payload', () => {
    const options = {
      id: 'my-highlight',
      priority: 5,
      selectors: ['#button', '.box'],
      styles: { outline: '3px solid red' },
      hoverStyles: { background: 'yellow' },
      focusStyles: { background: 'green' },
    };
    expect(normalizeOptions(options)).toEqual(options);
  });

  it('should flatten a one-dimensional menu into groups', () => {
    const menuItem = { id: 'action', title: 'Action' };
    // The channel payload is untyped at runtime, so a sender can send a flat menu.
    const options = { selectors: ['#button'], menu: [menuItem] } as unknown as HighlightOptions;
    expect(normalizeOptions(options)).toEqual(expect.objectContaining({ menu: [[menuItem]] }));
  });

  it('should keep an already two-dimensional menu unchanged', () => {
    const menuItem = { id: 'action', title: 'Action' };
    expect(
      normalizeOptions({ id: 'my-highlight', selectors: ['#button'], menu: [[menuItem]] })
    ).toEqual(expect.objectContaining({ menu: [[menuItem]] }));
  });

  it('should set menu to undefined when it is not an array', () => {
    const options = { selectors: ['#button'], menu: 'not-a-menu' } as unknown as HighlightOptions;
    expect(normalizeOptions(options)).toEqual(expect.objectContaining({ menu: undefined }));
  });
});
