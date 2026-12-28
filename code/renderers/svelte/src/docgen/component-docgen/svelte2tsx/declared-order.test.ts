import { describe, expect, it } from 'vitest';

import { printInDeclaredOrder, sortByDeclaration } from './declared-order.ts';

describe('sortByDeclaration', () => {
  it('orders items by the declaration, then the others in their order, then null and undefined', () => {
    const items = ['undefined', '"b"', 'number', 'null', '"a"'];
    expect(sortByDeclaration(items, ['"a"', '"b"'], (item) => item)).toEqual([
      '"a"',
      '"b"',
      'number',
      'null',
      'undefined',
    ]);
  });
});

describe('sortByDeclaration of members no declaration orders', () => {
  const sort = (items: string[], declared: string[] = []) =>
    sortByDeclaration(items, declared, (item) => item);

  it('orders string literals by code unit and numbers by value', () => {
    expect(sort(['"xs"', '"lg"', '"Md"', 'null'])).toEqual(['"Md"', '"lg"', '"xs"', 'null']);
    expect(sort(['10', '-1', '2'])).toEqual(['-1', '2', '10']);
  });

  it.each([[['2', '10', '"15"']], [['"15"', '10', '2']], [['10', '"15"', '2']]])(
    'puts numbers before strings whatever the order of %j',
    (items) => {
      expect(sort(items)).toEqual(['2', '10', '"15"']);
    }
  );

  it('puts the declared members first', () => {
    expect(sort(['"y"', '"z"', '"x"'], ['"z"'])).toEqual(['"z"', '"x"', '"y"']);
  });

  it('keeps the order of a union that holds other types', () => {
    expect(sort(['string', '"b"', '"a"'])).toEqual(['string', '"b"', '"a"']);
  });
});

describe('printInDeclaredOrder', () => {
  it('reorders the members of a printed union', () => {
    expect(
      printInDeclaredOrder('"large" | "medium" | "small"', ['"small"', '"medium"', '"large"'])
    ).toBe('"small" | "medium" | "large"');
  });

  it('puts null and undefined last', () => {
    expect(printInDeclaredOrder('undefined | null | string', [])).toBe('string | null | undefined');
  });

  it('does not split inside brackets or string literals', () => {
    expect(printInDeclaredOrder('"x | y" | Array<"a" | "b"> | { k: 1 | 2 } | undefined', [])).toBe(
      '"x | y" | Array<"a" | "b"> | { k: 1 | 2 } | undefined'
    );
    expect(printInDeclaredOrder('undefined | ((e: MouseEvent) => void)', [])).toBe(
      '((e: MouseEvent) => void) | undefined'
    );
  });

  it('keeps a function type whole', () => {
    expect(printInDeclaredOrder('() => undefined | string', ['string'])).toBe(
      '() => undefined | string'
    );
  });
});
