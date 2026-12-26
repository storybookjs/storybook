import { Component, forwardRef, lazy, memo } from 'react';
import { describe, expect, expectTypeOf, it } from 'vitest';

import { extractProps } from './extractProps.ts';

describe('extractProps', () => {
  const Plain = () => null;
  class ClassComponent extends Component {
    render() {
      return null;
    }
  }

  it('does not accept arbitrary values as component inputs', () => {
    type Input = Parameters<typeof extractProps>[0];
    expectTypeOf<Input>().not.toBeAny();
    expectTypeOf<string>().not.toMatchTypeOf<Input>();
    expectTypeOf<{ unrelated: true }>().not.toMatchTypeOf<Input>();
  });

  it('accepts regular, class, memo, forwardRef and lazy components', () => {
    const fixtures = [
      Plain,
      ClassComponent,
      memo(Plain),
      forwardRef(Plain),
      memo(forwardRef(Plain)),
      lazy(async () => ({ default: Plain })),
    ];
    for (const component of fixtures) {
      expect(extractProps(component).rows).toEqual([]);
    }
  });

  it('falls back to the inner component docgen when a memo wrapper has none', () => {
    const metadata = {
      props: {
        label: { type: { name: 'string' }, required: false, description: 'Label' },
      },
    };
    const inner = Object.assign(() => null, { __docgenInfo: metadata });
    const direct = extractProps(inner);
    expect(direct.rows).toHaveLength(1);
    expect(extractProps(memo(inner))).toEqual(direct);
    const wrapper = Object.assign(memo(inner), {
      __docgenInfo: {
        props: {
          other: { type: { name: 'number' }, required: false, description: 'Other' },
        },
      },
    });
    expect(extractProps(wrapper).rows.map(({ name }) => name)).toEqual(['other']);
  });
});
