import { describe, expect, it, vi } from 'vitest';

import { parseArgsParam } from '../preview-web/parseArgsParam.ts';
import { ArgsStore } from './ArgsStore.ts';

vi.mock('storybook/internal/client-logger');

const stringType = { type: { name: 'string' } };
const booleanType = { type: { name: 'boolean' } };

describe('ArgsStore', () => {
  describe('setInitial / get', () => {
    it('returns in a straightforward way', () => {
      const store = new ArgsStore();
      store.setInitial({ id: 'id', initialArgs: { foo: 'bar' } } as any);
      expect(store.get('id')).toEqual({ foo: 'bar' });
    });

    it('throws if you try to get non-existent', () => {
      const store = new ArgsStore();
      expect(() => store.get('id')).toThrow(/No args known/);
    });

    describe('on second call for same story', () => {
      describe('if initialArgs are unchanged', () => {
        it('does nothing if the args are untouched', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;
          store.setInitial(previousStory);

          const story = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;

          store.setInitial(story);
          expect(store.get(story.id)).toEqual({ a: '1', b: '1' });
        });

        it('retains any arg changes', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: false, c: 'unchanged' },
            argTypes: { a: stringType, b: booleanType, c: stringType },
          } as any;
          store.setInitial(previousStory);

          // NOTE: I'm not sure technically you should be allowed to set d here, but
          // let's make sure we behave sensibly if you do
          store.update('id', { a: 'update', b: true, d: 'update' });

          const story = {
            id: 'id',
            initialArgs: { a: '1', b: false, c: 'unchanged' },
            argTypes: { a: stringType, b: booleanType, c: stringType },
          } as any;

          store.setInitial(story);
          // In any case c is not retained.
          expect(store.get(story.id)).toEqual({ a: 'update', b: true, c: 'unchanged' });
        });
      });

      describe('when initialArgs change', () => {
        it('replaces old args with new if the args are untouched', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;
          store.setInitial(previousStory);

          const story = {
            id: 'id',
            initialArgs: { a: '1', c: '1' },
            argTypes: { a: stringType, c: stringType },
          } as any;

          store.setInitial(story);
          expect(store.get(story.id)).toEqual({ a: '1', c: '1' });
        });

        it('applies the same delta if the args are changed', () => {
          const store = new ArgsStore();

          const previousStory = {
            id: 'id',
            initialArgs: { a: '1', b: '1' },
            argTypes: { a: stringType, b: stringType },
          } as any;
          store.setInitial(previousStory);

          // NOTE: I'm not sure technically you should be allowed to set c here
          store.update('id', { a: 'update', c: 'update' });

          const story = {
            id: 'id',
            initialArgs: { a: '2', d: '2' },
            argTypes: { a: stringType, d: stringType },
          } as any;

          store.setInitial(story);
          // In any case c is not retained.
          expect(store.get(story.id)).toEqual({ a: 'update', d: '2' });
        });
      });
    });
  });

  describe('update', () => {
    it('overrides on a per-key basis', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      store.update('id', { foo: 'bar' });
      expect(store.get('id')).toEqual({ foo: 'bar' });

      store.update('id', { baz: 'bing' });
      expect(store.get('id')).toEqual({ foo: 'bar', baz: 'bing' });
    });

    it('does not merge objects', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      store.update('id', { obj: { foo: 'bar' } });
      expect(store.get('id')).toEqual({ obj: { foo: 'bar' } });

      store.update('id', { obj: { baz: 'bing' } });
      expect(store.get('id')).toEqual({ obj: { baz: 'bing' } });
    });

    it('does not set keys to undefined, it simply unsets them', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: { foo: 'bar' } } as any);

      store.update('id', { foo: undefined });
      expect('foo' in store.get('id')).toBe(false);
    });
  });

  describe('updateFromPersisted', () => {
    it('ensures the types of args are correct', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      const story = {
        id: 'id',
        argTypes: { a: stringType },
      } as any;
      store.updateFromPersisted(story, { a: 'str' });
      expect(store.get('id')).toEqual({ a: 'str' });

      store.updateFromPersisted(story, { a: 42 });
      expect(store.get('id')).toEqual({ a: '42' });
    });

    it('merges objects and sparse arrays', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: { a: { foo: 'bar' }, b: ['1', '2', '3'] } } as any);

      const story = {
        id: 'id',
        argTypes: {
          a: { type: { name: 'object', value: { name: 'string' } } },
          b: { type: { name: 'array', value: { name: 'string' } } },
        },
      } as any;
      store.updateFromPersisted(story, { a: { baz: 'bing' } });
      expect(store.get('id')).toEqual({
        a: { foo: 'bar', baz: 'bing' },
        b: ['1', '2', '3'],
      });

      store.updateFromPersisted(story, { b: [, , '4'] });
      expect(store.get('id')).toEqual({
        a: { foo: 'bar', baz: 'bing' },
        b: ['1', '2', '4'],
      });
    });

    it('checks args are allowed options', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: {} } as any);

      const story = {
        id: 'id',
        argTypes: { a: { type: { name: 'string' }, options: ['a', 'b'] } },
      } as any;
      store.updateFromPersisted(story, { a: 'random' });
      expect(store.get('id')).toEqual({});

      store.updateFromPersisted(story, { a: 'a' });
      expect(store.get('id')).toEqual({ a: 'a' });
    });

    // https://github.com/storybookjs/storybook/issues/19760
    describe('restores selected options', () => {
      const getSelected = (type: unknown, initial: string[] | undefined, url: string) => {
        const store = new ArgsStore();
        store.setInitial({ id: 'id', initialArgs: { x: initial } } as any);
        const story = { id: 'id', argTypes: { x: { type, options: ['a', 'b', 'c'] } } } as any;
        store.updateFromPersisted(story, parseArgsParam(url));
        return store.get('id').x;
      };

      it.each([
        { change: 'one added', initial: ['a'], url: 'x[1]:b', expected: ['a', 'b'] },
        {
          change: 'the last removed',
          initial: ['a', 'b'],
          url: 'x[1]:!undefined',
          expected: ['a'],
        },
        {
          change: 'the first removed',
          initial: ['a', 'b'],
          url: 'x[0]:b;x[1]:!undefined',
          expected: ['b'],
        },
        { change: 'no initial array', initial: undefined, url: 'x[1]:b', expected: ['b'] },
      ])('$change', ({ initial, url, expected }) => {
        const stringArray = { name: 'array', value: { name: 'string' } };
        expect(getSelected(stringArray, initial, url)).toStrictEqual(expected);
      });

      it.each([
        { type: 'a union', value: { name: 'union', value: [{ name: 'string' }] } },
        { type: 'a list, as builder docgen has it', value: [{ name: 'string' }] },
      ])('when the item type is $type', ({ value }) => {
        const type = { name: 'array', value };
        expect(getSelected(type, ['a', 'b'], 'x[0]:b;x[1]:!undefined')).toStrictEqual(['b']);
        expect(getSelected(type, ['a'], 'x[1]:random')).toStrictEqual(['a']);
      });
    });

    it('keeps numeric strings of args parsed from the URL', () => {
      const store = new ArgsStore();

      store.setInitial({ id: 'id', initialArgs: { code: 'abc', month: '01', count: 1 } } as any);

      const story = {
        id: 'id',
        argTypes: {
          code: stringType,
          month: { type: { name: 'string' }, options: ['01', '02', '03'] },
          count: { type: { name: 'number' } },
        },
      } as any;
      store.updateFromPersisted(story, parseArgsParam('code:007;month:03;count:1.50'));
      expect(store.get('id')).toEqual({ code: '007', month: '03', count: 1.5 });
    });

    // Server docgen keeps `argTypes` annotation-only, so a plain `args` entry arrives here without
    // a type and would be dropped rather than applied.
    describe('with docgenServer', () => {
      it('types args from their initial value when the story declares no argTypes', () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const store = new ArgsStore();
        const story = { id: 'id', initialArgs: { a: 'Button', b: 1 }, argTypes: {} } as any;
        store.setInitial(story);

        store.updateFromPersisted(story, { a: 'Hello world', b: '42' });
        expect(store.get('id')).toEqual({ a: 'Hello world', b: 42 });
      });
    });
  });
});
