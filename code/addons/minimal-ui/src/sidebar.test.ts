import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { API } from 'storybook/manager-api';

import { hideSidebarUnlessPreferred, interpretChange } from './sidebar.ts';
import { writeStored } from './storage.ts';

describe('interpretChange', () => {
  it.each([
    ['the sidebar alone', { nav: false, panel: true }, { nav: true, panel: true }, 'preference'],
    ['the panel alone', { nav: false, panel: true }, { nav: false, panel: false }, 'none'],
    ['entering full screen', { nav: true, panel: true }, { nav: false, panel: false }, 'none'],
    [
      'leaving full screen',
      { nav: false, panel: false },
      { nav: true, panel: true },
      'left-fullscreen',
    ],
  ] as const)('reads a change of %s', (_, previous, next, expected) => {
    expect(interpretChange(previous, next)).toBe(expected);
  });
});

describe('hideSidebarUnlessPreferred', () => {
  const setSizes = vi.fn();
  const api = { setSizes } as unknown as API;

  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
    });
    setSizes.mockClear();
  });

  it('hides the sidebar by default', () => {
    hideSidebarUnlessPreferred(api);
    expect(setSizes).toHaveBeenCalledWith({ navSize: 0 });
  });

  it('leaves the sidebar alone when the user brought it back', () => {
    writeStored('sidebar-shown', true);
    hideSidebarUnlessPreferred(api);
    expect(setSizes).not.toHaveBeenCalled();
  });
});
