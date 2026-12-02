import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { TypeMeta, createChecker, type ComponentMeta } from 'vue-component-meta';

import {
  CHECKER_OPTIONS,
  applyVueDocgenApiTempFixes,
  collectComponentMetaSources,
  getVueDocgenApiAliases,
} from './component-meta.ts';

/**
 * Minimal meta: the fallback merge only reads and appends slots, so the other sections stay
 * empty. `parseMulti` runs against the SFCs in `__testfixtures__`, so the merge is exercised
 * with real vue-docgen-api output rather than hand-built slot descriptors.
 */
const metaWithoutSlots = (): ComponentMeta =>
  ({
    type: TypeMeta.Unknown,
    props: [],
    events: [],
    slots: [],
    exposed: [],
  }) as unknown as ComponentMeta;

const fixturePath = (name: string) =>
  fileURLToPath(new URL(`./__testfixtures__/${name}`, import.meta.url));

describe('applyVueDocgenApiTempFixes template slots', () => {
  it('should fold a dynamic outlet with a literal fallback to that fallback name', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('dynamic-slot-fallback.vue'),
      [metaWithoutSlots()],
      ['default']
    );

    expect(meta?.slots).toEqual([
      expect.objectContaining({ name: 'default', type: '{}', schema: '{}' }),
    ]);
  });

  it('should drop a dynamic outlet whose name cannot be resolved', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('dynamic-slot-bare.vue'),
      [metaWithoutSlots()],
      ['default']
    );

    expect(meta?.slots).toEqual([]);
  });

  it('should pass static slot names through unchanged, bindings included', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('static-slots.vue'),
      [metaWithoutSlots()],
      ['default']
    );

    expect(meta?.slots).toEqual([
      expect.objectContaining({ name: 'item-row', type: '{ item: unknown }' }),
      expect.objectContaining({ name: 'default', type: '{}' }),
    ]);
  });

  it('should fold a dynamic outlet onto its static sibling without duplicating it', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('static-and-folded-slot.vue'),
      [metaWithoutSlots()],
      ['default']
    );

    expect(meta?.slots.map((slot) => slot.name)).toEqual(['header']);
  });

  it('should keep a static slot name when its v-bind spread happens to carry a "name" key', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('static-slot-name-bind-spread.vue'),
      [metaWithoutSlots()],
      ['default']
    );

    expect(meta?.slots).toEqual([
      expect.objectContaining({ name: 'header', type: '{ name: unknown; item: unknown }' }),
    ]);
  });
});

describe('getVueDocgenApiAliases', () => {
  it('should map prefix wildcards to absolute directories under baseUrl', () => {
    expect(
      getVueDocgenApiAliases({
        baseUrl: '/project',
        paths: { '#types/*': ['./types/*', './fallback/*'], '@/*': ['/abs/src/*'] },
      })
    ).toEqual({ '#types': resolve('/project', 'types'), '@': '/abs/src' });
  });

  it('should fall back to the tsconfig directory when no baseUrl is set', () => {
    expect(
      getVueDocgenApiAliases({
        pathsBasePath: '/project/.storybook',
        paths: { '#a/*': ['../a/*'] },
      })
    ).toEqual({ '#a': resolve('/project', 'a') });
  });

  it('should skip mappings vue-docgen-api cannot match by prefix', () => {
    expect(
      getVueDocgenApiAliases({
        baseUrl: '/project',
        paths: { '#brand': ['./brand'], '#icons/*.svg': ['./icons/*.svg'], '*': ['./*'] },
      })
    ).toBeUndefined();
  });

  it('should return undefined without paths', () => {
    expect(getVueDocgenApiAliases({ baseUrl: '/project' })).toBeUndefined();
    expect(getVueDocgenApiAliases(undefined)).toBeUndefined();
  });
});

describe('vue-docgen-api fallback with tsconfig path aliases', () => {
  const aliasedEmits = fixturePath('aliased-types/aliased-emits.vue');

  const metaWithSaveEvent = (): ComponentMeta =>
    ({
      ...metaWithoutSlots(),
      events: [{ name: 'save', description: '', tags: [], type: '[value: string]' }],
    }) as unknown as ComponentMeta;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should merge the description of an event declared through an aliased type import', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      aliasedEmits,
      [metaWithSaveEvent()],
      ['default'],
      { alias: { '#fixture-types': fixturePath('aliased-types/types') } }
    );

    expect(meta?.events[0]?.description).toBe('Fired when the value is saved.');
  });

  it('should keep the fallback when an aliased type import points at a .vue file', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('aliased-types/aliased-sfc-type.vue'),
      [metaWithoutSlots()],
      ['default'],
      { alias: { '#fixture-types': fixturePath('aliased-types/types') } }
    );

    expect(meta?.slots.map((slot) => slot.name)).toEqual(['footer']);
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('#fixture-types/base.vue'));
  });

  it('should keep the fallback when a relative type import points at a .vue file', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('aliased-types/relative-sfc-type.vue'),
      [metaWithoutSlots()],
      ['default']
    );

    expect(meta?.slots.map((slot) => slot.name)).toEqual(['footer']);
  });

  it('should still read the other type sources of a file that imports a type from a .vue file', async () => {
    const [meta] = await applyVueDocgenApiTempFixes(
      fixturePath('aliased-types/mixed-type-sources.vue'),
      [metaWithSaveEvent()],
      ['default'],
      { alias: { '#fixture-types': fixturePath('aliased-types/types') } }
    );

    expect(meta?.events[0]?.description).toBe('Fired when the value is saved.');
  });

  it('should resolve the aliases from the checker tsconfig without warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const checker = createChecker(fixturePath('aliased-types/tsconfig.json'), CHECKER_OPTIONS);

    const [source] = await collectComponentMetaSources(checker, aliasedEmits);

    expect(source?.events).toEqual([
      expect.objectContaining({ name: 'save', description: 'Fired when the value is saved.' }),
    ]);
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('#fixture-types/emits'));
  });
});
