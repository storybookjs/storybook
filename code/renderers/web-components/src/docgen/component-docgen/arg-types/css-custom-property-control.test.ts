import { describe, expect, it } from 'vitest';

import { cssCustomPropertyControl } from './css-custom-property-control.ts';

describe('cssCustomPropertyControl', () => {
  it('maps CSS custom property syntax to a control type', () => {
    expect(cssCustomPropertyControl('<color>')).toEqual({
      type: { name: 'string' },
      control: { type: 'color' },
    });
    expect(cssCustomPropertyControl('<number>')).toEqual({ type: { name: 'number' } });
    expect(cssCustomPropertyControl('<integer>')).toEqual({ type: { name: 'number' } });
    expect(cssCustomPropertyControl('<length>')).toEqual({ type: { name: 'string' } });
    expect(cssCustomPropertyControl(undefined)).toEqual({ type: { name: 'string' } });
  });

  it('matches syntax case-insensitively', () => {
    expect(cssCustomPropertyControl('<Color>')).toEqual({
      type: { name: 'string' },
      control: { type: 'color' },
    });
    expect(cssCustomPropertyControl('<Number>')).toEqual({ type: { name: 'number' } });
  });
});
