import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DocgenPayload, StrictArgTypes } from 'storybook/internal/types';

import { clearChannel, setChannel } from '../../../channels/channel-slot.ts';
import { Channel } from '../../../channels/main.ts';
import { clearRegistry, registerService } from '../../../shared/open-service/service-registry.ts';
import { docgenServiceDef } from '../../../shared/open-service/services/docgen/definition.ts';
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
      const createDocgenPayload = (id: string, argTypes: StrictArgTypes): DocgenPayload => ({
        id,
        name: 'Button',
        path: './Button.tsx',
        jsDocTags: {},
        argTypes,
      });

      const registerMockDocgenService = (initialComponents: Record<string, DocgenPayload> = {}) => {
        setChannel(new Channel({}));
        const components: Record<string, DocgenPayload | undefined> = { ...initialComponents };
        const service = registerService(docgenServiceDef, {
          commands: {
            extractDocgen: {
              handler: async ({ id }, ctx) => {
                const payload = components[id];
                ctx.self.setState((draft) => {
                  if (payload) {
                    draft.components[id] = payload;
                  } else {
                    delete draft.components[id];
                  }
                });
                return payload;
              },
            },
          },
        });

        const seed = async (id: string, payload: DocgenPayload | undefined) => {
          components[id] = payload;
          await service.commands.extractDocgen({ id });
        };

        return { service, seed };
      };

      afterEach(() => {
        clearRegistry();
        clearChannel();
        vi.unstubAllGlobals();
      });

      it('types args from their initial value when the story declares no argTypes', () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const store = new ArgsStore();
        const story = { id: 'id', initialArgs: { a: 'Button', b: 1 }, argTypes: {} } as any;
        store.setInitial(story);

        store.updateFromPersisted(story, { a: 'Hello world', b: '42' });
        expect(store.get('id')).toEqual({ a: 'Hello world', b: 42 });
      });

      it('applies persisted args for component props known only to server docgen', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const docgenArgTypes: StrictArgTypes = {
          size: {
            name: 'size',
            type: { name: 'enum', value: ['small', 'medium', 'large'] },
          },
          disabled: { name: 'disabled', type: { name: 'boolean' } },
          count: { name: 'count', type: { name: 'number' } },
        };
        const { seed } = registerMockDocgenService();
        await seed('example-button', createDocgenPayload('example-button', docgenArgTypes));

        const store = new ArgsStore();
        const story = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { primary: true, label: 'Button' },
          argTypes: { backgroundColor: { control: 'color' } },
        } as any;
        store.setInitial(story);

        store.updateFromPersisted(
          story,
          parseArgsParam('size:large;label:Changed;disabled:true;count:3')
        );

        expect(store.get(story.id)).toEqual({
          primary: true,
          label: 'Changed',
          size: 'large',
          disabled: true,
          count: 3,
        });
        // Story argTypes remain annotation-only and unmutated
        expect(story.argTypes).toEqual({ backgroundColor: { control: 'color' } });
      });

      it('drops invalid enum values against real provider docgen output without explicit options', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const docgenArgTypes: StrictArgTypes = {
          size: {
            name: 'size',
            type: { name: 'enum', value: ['small', 'medium', 'large'] },
          },
        };
        const { seed } = registerMockDocgenService();
        await seed('example-button', createDocgenPayload('example-button', docgenArgTypes));

        const store = new ArgsStore();
        const story = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { label: 'Button' },
          argTypes: {},
        } as any;
        store.setInitial(story);

        store.updateFromPersisted(story, parseArgsParam('size:huge;label:Changed'));
        expect(store.get(story.id)).toEqual({ label: 'Changed' });

        store.updateFromPersisted(story, parseArgsParam('size:large'));
        expect(store.get(story.id)).toEqual({ label: 'Changed', size: 'large' });
      });

      it('keeps hidden args excluded from controls during persisted arg validation', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const docgenArgTypes: StrictArgTypes = {
          size: {
            name: 'size',
            type: { name: 'enum', value: ['small', 'medium', 'large'] },
          },
        };
        const { seed } = registerMockDocgenService();
        await seed('example-button', createDocgenPayload('example-button', docgenArgTypes));

        const store = new ArgsStore();
        const story = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { label: 'Button' },
          argTypes: {},
          parameters: { controls: { exclude: ['size'] } },
        } as any;
        store.setInitial(story);

        store.updateFromPersisted(story, parseArgsParam('size:large'));
        expect(store.get(story.id)).toEqual({ label: 'Button', size: 'large' });
      });

      it('validates server-docgen options and lets story argTypes override them', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const docgenArgTypes: StrictArgTypes = {
          size: {
            name: 'size',
            type: { name: 'enum', value: ['small', 'medium', 'large'] },
          },
        };
        const { seed } = registerMockDocgenService();
        await seed('example-button', createDocgenPayload('example-button', docgenArgTypes));

        const store = new ArgsStore();
        const story = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { label: 'Button' },
          argTypes: {
            size: { options: ['small', 'large'] },
          },
        } as any;
        store.setInitial(story);

        // 'medium' is allowed by docgen, but excluded by the story's explicit argTypes override
        store.updateFromPersisted(story, parseArgsParam('size:medium;label:Changed'));
        expect(store.get(story.id)).toEqual({ label: 'Changed' });

        store.updateFromPersisted(story, parseArgsParam('size:large'));
        expect(store.get(story.id)).toEqual({ label: 'Changed', size: 'large' });
      });

      it('retains docgen-typed persisted args when initialArgs change on reload', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const docgenArgTypes: StrictArgTypes = {
          size: {
            name: 'size',
            type: { name: 'enum', value: ['small', 'medium', 'large'] },
          },
        };
        const { seed } = registerMockDocgenService();
        await seed('example-button', createDocgenPayload('example-button', docgenArgTypes));

        const store = new ArgsStore();
        const initialStory = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { label: 'Button' },
          argTypes: {},
        } as any;
        store.setInitial(initialStory);
        store.updateFromPersisted(initialStory, parseArgsParam('size:large'));

        const reloadedStory = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { label: 'Updated Button' },
          argTypes: {},
        } as any;
        store.setInitial(reloadedStory);

        expect(store.get(reloadedStory.id)).toEqual({
          label: 'Updated Button',
          size: 'large',
        });
      });

      it('drops persisted args when server docgen removes the prop or narrows its options on reload', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const { seed } = registerMockDocgenService();
        await seed(
          'example-button',
          createDocgenPayload('example-button', {
            size: {
              name: 'size',
              type: { name: 'enum', value: ['small', 'medium', 'large'] },
            },
            variant: {
              name: 'variant',
              type: { name: 'enum', value: ['solid', 'outline'] },
            },
          })
        );

        const store = new ArgsStore();
        const initialStory = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { label: 'Button' },
          argTypes: {},
        } as any;
        store.setInitial(initialStory);
        store.updateFromPersisted(initialStory, parseArgsParam('size:large;variant:outline'));
        expect(store.get(initialStory.id)).toEqual({
          label: 'Button',
          size: 'large',
          variant: 'outline',
        });

        // Component edit removes `variant` and narrows `size` options to exclude `large`
        await seed(
          'example-button',
          createDocgenPayload('example-button', {
            size: {
              name: 'size',
              type: { name: 'enum', value: ['small', 'medium'] },
            },
          })
        );

        const reloadedStory = {
          id: 'example-button--primary',
          componentId: 'example-button',
          initialArgs: { label: 'Updated Button' },
          argTypes: {},
        } as any;
        store.setInitial(reloadedStory);

        expect(store.get(reloadedStory.id)).toEqual({
          label: 'Updated Button',
        });
      });
    });
  });
});
