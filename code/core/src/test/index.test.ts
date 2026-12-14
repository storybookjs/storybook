// @vitest-environment happy-dom
import { describe, it, test } from 'vitest';

import packageJson from '../../package.json' with { type: 'json' };
import { action } from '../actions/index.ts';
import { globalsNameReferenceMap } from '../preview/globals/globals.ts';
import * as root from './index.ts';
import { expect, fn, isMockFunction } from './index.ts';
import { traverseArgs } from './preview.ts';

it('storybook expect and fn can be used in vitest test', () => {
  const spy = fn();
  spy(1);
  expect(spy).toHaveBeenCalledWith(1);
});

const parts = Object.entries(packageJson.exports).filter(([name]) =>
  name.startsWith('./internal/test/')
) as [string, { code: string }][];

it.each(parts)(
  'exports everything of %s, which the preview reads from the global of storybook/test',
  async (name, { code }) => {
    expect(globalsNameReferenceMap).toHaveProperty(
      [name.replace('.', 'storybook')],
      globalsNameReferenceMap['storybook/test']
    );

    const part = await import(/* @vite-ignore */ code.replace('./src/test/', './'));
    for (const [exportName, value] of Object.entries(part)) {
      expect((root as Record<string, unknown>)[exportName], exportName).toBe(value);
    }
  }
);

describe('traverseArgs', () => {
  const args = {
    deep: {
      deeper: {
        fnKey: fn(),
        actionKey: action('name'),
      },
    },
    arg2: Object.freeze({ frozen: true }),
  };

  expect(args.deep.deeper.fnKey.getMockName()).toEqual('vi.fn()');

  const traversed = traverseArgs(args) as typeof args;

  test('The same structure is maintained', () =>
    expect(traversed).toEqual({
      deep: {
        deeper: {
          fnKey: args.deep.deeper.fnKey,
          actionKey: args.deep.deeper.actionKey,
        },
      },
      // We don't mutate frozen objects, but we do insert them back in the tree
      arg2: args.arg2,
    }));

  test('The mock name is mutated to be the arg key', () =>
    expect(traversed.deep.deeper.fnKey.getMockName()).toEqual('fnKey'));

  const actionFn = traversed.deep.deeper.actionKey;

  test('Actions are wrapped in a spy', () => expect(isMockFunction(actionFn)).toBeTruthy());
  test('The spy of the action is also matching the arg key ', () =>
    expect(isMockFunction(actionFn) && actionFn.getMockName()).toEqual('actionKey'));
});
