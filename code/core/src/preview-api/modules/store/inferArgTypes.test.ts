import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/client-logger';

import type { PreparedStory } from 'storybook/internal/types';

import { buildArgsParam } from '../../../router/utils.ts';
import { parseArgsParam } from '../preview-web/parseArgsParam.ts';
import { ArgsStore } from './ArgsStore.ts';
import { inferArgTypes } from './inferArgTypes.ts';

vi.mock('storybook/internal/client-logger');

describe('inferArgTypes', () => {
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
  });

  it('infers scalar types', () => {
    expect(
      inferArgTypes({
        initialArgs: {
          a: true,
          b: 'string',
          c: 1,
          d: () => {},
          e: Symbol('foo'),
        },
      } as any)
    ).toEqual({
      a: { name: 'a', type: { name: 'boolean' } },
      b: { name: 'b', type: { name: 'string' } },
      c: { name: 'c', type: { name: 'number' } },
      d: { name: 'd', type: { name: 'function' } },
      e: { name: 'e', type: { name: 'symbol' } },
    });
  });

  it('infers array types', () => {
    expect(
      inferArgTypes({
        initialArgs: {
          a: [1, 2, 3],
          b: ['a', 'b', 'c'],
          c: [],
        },
      } as any)
    ).toEqual({
      a: { name: 'a', type: { name: 'array', value: { name: 'number' } } },
      b: { name: 'b', type: { name: 'array', value: { name: 'string' } } },
      c: { name: 'c', type: { name: 'array', value: { name: 'other', value: 'unknown' } } },
    });
  });

  it('infers object types', () => {
    expect(
      inferArgTypes({
        initialArgs: {
          a: {
            x: 'string',
            y: 1,
          },
        },
      } as any)
    ).toEqual({
      a: {
        name: 'a',
        type: { name: 'object', value: { x: { name: 'string' }, y: { name: 'number' } } },
      },
    });
  });

  it('infers nested types', () => {
    expect(
      inferArgTypes({
        initialArgs: {
          a: [
            {
              x: 'string',
            },
          ],
        },
      } as any)
    ).toEqual({
      a: {
        name: 'a',
        type: { name: 'array', value: { name: 'object', value: { x: { name: 'string' } } } },
      },
    });
  });

  it('avoid cycles', () => {
    const cyclic: any = {};
    cyclic.foo = cyclic;

    expect(
      inferArgTypes({
        initialArgs: {
          a: cyclic,
        },
      } as any)
    ).toEqual({
      a: {
        name: 'a',
        type: { name: 'object', value: { foo: { name: 'other', value: 'cyclic object' } } },
      },
    });
    expect(logger.warn).toHaveBeenCalled();
  });

  it('ensures names', () => {
    expect(
      inferArgTypes({
        initialArgs: {
          a: 1,
        },
        argTypes: {
          a: {
            control: {
              type: 'range',
            },
          },
        },
      } as any)
    ).toEqual({
      a: {
        name: 'a',
        type: { name: 'number' },
        control: { type: 'range' },
      },
    });
  });

  it('ensures names even with no arg', () => {
    expect(
      inferArgTypes({
        argTypes: {
          a: {
            type: {
              name: 'string',
            },
          },
        },
      } as any)
    ).toEqual({
      a: {
        name: 'a',
        type: { name: 'string' },
      },
    });
  });

  it('uses toJSON() result for cyclic objects that define a valid toJSON()', () => {
    const cyclic: any = { a: 1 };
    cyclic.self = cyclic;
    Object.defineProperty(cyclic, 'toJSON', {
      value: () => ({ a: 1, self: 'cyclic reference' }),
      enumerable: false,
    });

    expect(
      inferArgTypes({
        initialArgs: { a: cyclic },
      } as any)
    ).toEqual({
      a: {
        name: 'a',
        type: {
          name: 'object',
          value: { a: { name: 'number' }, self: { name: 'string' } },
        },
      },
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('does not infer types for args that already have an argType', () => {
    expect(
      inferArgTypes({
        initialArgs: {
          size: 'large',
        },
        argTypes: {
          size: {
            type: {
              name: 'enum',
              value: ['small', 'medium', 'large'],
            },
          },
        },
      } as any)
    ).toEqual({
      size: {
        name: 'size',
        type: { name: 'enum', value: ['small', 'medium', 'large'] },
      },
    });
  });
  it('uses JSON serialization semantics for key-aware toJSON on cyclic args', () => {
    const cyclic: any = { a: 1 };
    cyclic.self = cyclic;
    Object.defineProperty(cyclic, 'toJSON', {
      value: (key: string) => (key === 'a' ? { a: 1, self: 'cyclic reference' } : cyclic),
      enumerable: false,
    });

    expect(inferArgTypes({ initialArgs: { a: cyclic } } as any)).toEqual({
      a: {
        name: 'a',
        type: {
          name: 'object',
          value: { a: { name: 'number' }, self: { name: 'string' } },
        },
      },
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('uses JSON serialization semantics for nested toJSON in cyclic args', () => {
    const child: any = { value: 'child' };
    child.self = child;
    Object.defineProperty(child, 'toJSON', {
      value: (key: string) =>
        key === 'child' ? { value: 'child', self: 'cyclic reference' } : child,
      enumerable: false,
    });

    const wrapper = { child };

    expect(inferArgTypes({ initialArgs: { wrapper } } as any)).toEqual({
      wrapper: {
        name: 'wrapper',
        type: {
          name: 'object',
          value: {
            child: {
              name: 'object',
              value: {
                value: { name: 'string' },
                self: { name: 'string' },
              },
            },
          },
        },
      },
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('warns when toJSON returns the value itself (cycle falls through JSON.stringify)', () => {
    // JSON.stringify({a: cyclic}) calls cyclic.toJSON('a') → returns `this` = cyclic,
    // then tries to stringify cyclic as a plain object (self-reference) → throws.
    // The catch falls through to the cycle warning.
    const cyclic: any = {};
    cyclic.foo = cyclic;
    cyclic.toJSON = function () {
      return this;
    };

    inferArgTypes({ initialArgs: { a: cyclic } } as any);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('treats a throwing toJSON as a regular function field', () => {
    // toJSON is never called by inferArgTypes; it is merely a property on the object.
    // A non-cyclic object walks normally and the toJSON function appears as a typed field.
    const value = {
      x: 1,
      toJSON() {
        throw new Error('serialization unavailable');
      },
    };

    expect(
      inferArgTypes({
        initialArgs: { a: value },
      } as any)
    ).toEqual({
      a: {
        name: 'a',
        type: {
          name: 'object',
          value: { x: { name: 'number' }, toJSON: { name: 'function' } },
        },
      },
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('caches repeated references to the same non-cyclic arg without false cycle', () => {
    // The shared-reference cache prevents the second arg from re-walking the
    // already-processed object and must not produce a spurious cycle warning.
    const shared = { foo: 'bar' };

    expect(inferArgTypes({ initialArgs: { a: shared, b: shared } } as any)).toEqual({
      a: { name: 'a', type: { name: 'object', value: { foo: { name: 'string' } } } },
      b: { name: 'b', type: { name: 'object', value: { foo: { name: 'string' } } } },
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('infers Date args as object type (not string)', () => {
    // Date has no enumerable own properties, so inferType returns {name:'object', value:{}}.
    // The JSON.stringify fallback is not triggered (no cycle), so Date.prototype.toJSON
    // is never consulted and the type is not changed to string.
    const inferred = inferArgTypes({ initialArgs: { date: new Date('2024-01-15') } } as any);
    expect(inferred.date.type).toEqual({ name: 'object', value: {} });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('restores a numeric date-control value from persisted URL args', () => {
    const initialArgs = { date: new Date('2024-01-15T00:00:00.000Z') };
    const selected = new Date('2024-02-15T00:00:00.000Z').getTime();
    const argTypes = inferArgTypes({ id: 'date-story', initialArgs, argTypes: {} });
    const story = { id: 'date-story', initialArgs, argTypes } as unknown as PreparedStory;
    const store = new ArgsStore();
    store.setInitial(story);
    // The date control emits milliseconds, not an ISO string.
    const param = buildArgsParam(initialArgs, { date: selected });
    const persisted = parseArgsParam(param);
    expect(persisted).toEqual({ date: selected });
    store.updateFromPersisted(story, persisted);
    expect(store.get(story.id)).toEqual({ date: selected });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('warns when serialization throws for a cyclic arg', () => {
    const cyclic: { self?: unknown; toJSON: () => never } = {
      toJSON() {
        throw new Error('serialization unavailable');
      },
    };
    cyclic.self = cyclic;
    expect(
      inferArgTypes({ id: 'story', initialArgs: { cyclic }, argTypes: {} }).cyclic.type
    ).toEqual({
      name: 'object',
      value: { self: { name: 'other', value: 'cyclic object' }, toJSON: { name: 'function' } },
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('serializes each repeated cyclic arg using its own key', () => {
    const shared: { self?: unknown; toJSON: (key: string) => unknown } = {
      toJSON(key) {
        return key === 'first' ? { value: 1 } : { value: 'second' };
      },
    };
    shared.self = shared;
    const types = inferArgTypes({
      id: 'story',
      initialArgs: { first: shared, second: shared },
      argTypes: {},
    });
    expect(types.first.type).toEqual({ name: 'object', value: { value: { name: 'number' } } });
    expect(types.second.type).toEqual({ name: 'object', value: { value: { name: 'string' } } });
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
