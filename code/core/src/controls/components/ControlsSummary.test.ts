import { describe, expect, it } from 'vitest';

import type { StrictArgTypes } from 'storybook/internal/types';

import { getControlRows } from './ControlsSummary.tsx';

const rows = {
  label: { name: 'label', control: { type: 'text' } },
  onClick: { name: 'onClick' },
  hidden: { name: 'hidden', control: { type: 'text' }, table: { disable: true } },
  off: { name: 'off', control: { disable: true } },
  size: { name: 'size', control: { type: 'radio' } },
  count: { name: 'count', control: { type: 'number' }, if: { arg: 'hasCount' } },
} as unknown as StrictArgTypes;

const getKeys = (...params: Parameters<typeof getControlRows>) =>
  getControlRows(...params).map(({ key }) => key);

describe('getControlRows', () => {
  it('leaves out args without a visible control', () => {
    expect(getKeys(rows, {}, {}, {})).toEqual(['label', 'size']);
  });

  it('starts with the args that the story sets', () => {
    expect(getKeys(rows, { size: 'small' }, { size: 'small' }, {})).toEqual(['size', 'label']);
  });

  it('follows the conditions of the args', () => {
    expect(getKeys(rows, { hasCount: true }, {}, {})).toEqual(['label', 'size', 'count']);
  });
});
