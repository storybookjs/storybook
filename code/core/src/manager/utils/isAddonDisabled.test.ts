import { describe, expect, it, vi } from 'vitest';

import { isAddonDisabled } from './isAddonDisabled.ts';

describe('isAddonDisabled', () => {
  it('keeps manager-only items available without preview parameters', () => {
    expect(isAddonDisabled({}, undefined)).toBe(false);
    expect(isAddonDisabled({ paramKey: 'info' }, {})).toBe(false);
    expect(isAddonDisabled({ disabled: true }, {})).toBe(true);
  });

  it('checks the active preview even when projects use the same story ID', () => {
    const item = { disabled: (parameters?: Record<string, unknown>) => !parameters?.info };
    expect(isAddonDisabled(item, undefined)).toBe(true);
    expect(isAddonDisabled(item, { info: { owner: 'Catalog' } })).toBe(false);
    expect(isAddonDisabled(item, {})).toBe(true);
  });

  it('honors a story opt-out before checking compatibility', () => {
    const disabled = vi.fn(() => false);
    expect(isAddonDisabled({ paramKey: 'info', disabled }, { info: { disable: true } })).toBe(true);
    expect(disabled).not.toHaveBeenCalled();
  });
});
