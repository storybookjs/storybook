import { expect, it } from 'vitest';

import { createServerArgTypes } from './create-server-arg-types.ts';

it('gives no control to a prop that holds an element of the page, no row to one it binds, and an object control to another object', () => {
  const argTypes = createServerArgTypes({
    props: [
      {
        name: 'ref',
        type: {
          type: 'union',
          types: [{ type: 'object', text: 'HTMLDivElement' }, { type: 'null' }],
        },
        jsDocTags: [{ name: 'bindable', text: '' }],
      },
      {
        name: 'anchor',
        type: {
          type: 'union',
          types: [
            { type: 'object', text: 'HTMLAnchorElement' },
            { type: 'object', text: 'SVGElement' },
          ],
        },
      },
      { name: 'form', type: { type: 'array', text: 'HTMLFormElement' } },
      { name: 'user', type: { type: 'object', text: '{ name: string; }' } },
      { name: 'row', type: { type: 'object', text: 'TableElement' } },
    ],
  });

  expect([argTypes.ref.control, argTypes.ref.table?.disable]).toEqual([false, true]);
  for (const name of ['anchor', 'form']) {
    expect([argTypes[name].control, argTypes[name].table?.disable]).toEqual([false, undefined]);
  }
  expect(argTypes.user.table?.disable).toBeUndefined();
  expect(argTypes.user.control).toEqual({ type: 'object' });
  expect(argTypes.row.control).toEqual({ type: 'object' });
});
