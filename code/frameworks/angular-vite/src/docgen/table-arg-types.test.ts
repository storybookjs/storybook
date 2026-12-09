import { describe, expect, it } from 'vitest';

import { tableArgTypes } from './table-arg-types.ts';

const label = { name: 'label', type: { name: 'string' as const }, table: { category: 'inputs' } };
const onClick = {
  name: 'onClick',
  type: { name: 'other' as const, value: 'void' },
  action: 'onClick',
  table: { category: 'outputs', type: { summary: 'EventEmitter' } },
};

describe('tableArgTypes', () => {
  it('types an output and a method as the functions they are, which no control writes', () => {
    const reset = {
      name: 'reset',
      type: { name: 'other' as const, value: 'void' },
      table: { category: 'methods' },
    };

    expect(tableArgTypes({ label, onClick, reset }, {})).toEqual({
      label,
      onClick: { ...onClick, type: { name: 'function' } },
      reset: { ...reset, type: { name: 'function' } },
    });
  });

  it('gives no row to the attributes its selector names, nor to content it does not draw', () => {
    const rows = tableArgTypes(
      { label },
      {
        selector: 'button[sbAction]:not([disabled]), a[sbAction][tone=quiet]',
        projectsContent: false,
      }
    );

    expect(rows).toEqual({
      label,
      sbAction: { name: 'sbAction', table: { disable: true } },
      tone: { name: 'tone', table: { disable: true } },
      children: { name: 'children', table: { disable: true } },
    });
  });

  it('keeps an input its selector names, and content where the template draws it or is not read', () => {
    const tone = { name: 'tone', type: { name: 'string' as const }, table: { category: 'inputs' } };

    expect(tableArgTypes({ tone }, { selector: 'x-chip[tone]', projectsContent: true })).toEqual({
      tone,
    });
    expect(tableArgTypes({}, { selector: 'x-chip' })).toEqual({});
  });
});
